"""Build only authored curriculum from source. Never connect to the personal database."""
import hashlib
import json
import os
import sys
from pathlib import Path
from collections import defaultdict

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
os.environ.update(DATABASE_URL="sqlite://", APP_ENV="development")
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from app.main import app  # register model metadata
from app.core.database import Base
from app.content_import import load_content, _import_data
from app.assessment_content import import_assessment_pack, load_assessment_pack
from app.curriculum_models import CefrLevel, Lesson, LessonSection, Exercise, ExerciseOption, Unit
from app.services.exercise_formats import snapshot
from app.services.grading_service import grade_saved
from app.services.learning_service import lesson_vocabulary
from app.curriculum_models import LessonDialogue, DialogueTurn
from app.ai.scenarios import SCENARIOS

levels = ["A1","A2","B1","B2","C1","C2"]
content = ROOT / "backend/content"
engine = create_engine("sqlite://")
Base.metadata.create_all(engine)
with Session(engine) as db:
    for rank, level in enumerate(levels,1):
        db.add(CefrLevel(code=level,display_name=level,description=level+" French",rank=rank))
    db.flush()
    _import_data(db, load_content(content/"a1/course.json"))
    for release in json.loads((content/"imported-personal-releases.json").read_text())["releases"]:
        file = (ROOT / release["file"].replace("\\","/")).resolve()
        if not file.is_relative_to(content) or file.suffix != ".json":
            raise ValueError("Invalid source path")
        import_assessment_pack(db, load_assessment_pack(file))
    db.flush()
    groups = {l:dict(lessons=[],chats=[]) for l in levels}
    for c in SCENARIOS:
        groups[c.cefr_level]["chats"].append(dict(title=c.title, description=c.description, opening=c.opening_french, role=c.tutor_role, words=c.suggested_vocabulary))
    sections, options, questions = defaultdict(list), defaultdict(list), defaultdict(list)
    for section in db.scalars(select(LessonSection).order_by(LessonSection.sequence_order)):
        sections[section.lesson_id].append([section.title,section.body_content])
    for option in db.scalars(select(ExerciseOption).order_by(ExerciseOption.sequence_order)):
        options[option.exercise_id].append(option)
    for e in db.scalars(select(Exercise).order_by(Exercise.sequence_order)):
        s=snapshot(e,options[e.id])
        q=dict(kind=s["type"],prompt=s["prompt"],help=s["instructions"],why=s["explanation"])
        if "correct_option_id" in s:
            q["choices"]=[o["text"] for o in s["options"]]
            q["key"]=next(i for i,o in enumerate(s["options"]) if o["id"]==s["correct_option_id"])
            if "text_fr" in s: q["audio"]=s["text_fr"]
            a=dict(selected_option_id=s["correct_option_id"])
        elif "accepted_orders" in s:
            tiles=sorted(s["tiles"],key=lambda t:t["text"])
            ids=[t["id"] for t in tiles]
            q["tiles"]=[t["text"] for t in tiles]
            q["orders"]=[[ids.index(i) for i in order] for order in s["accepted_orders"]]
            a=dict(tile_ids=s["accepted_orders"][0])
        elif "answer_pairs" in s:
            left,right=[sorted(s[k],key=lambda t:t["text"]) for k in ("left_items","right_items")]
            q["left"]=[t["text"] for t in left]
            q["right"]=[t["text"] for t in right]
            q["pairs"]=[[r["id"] for r in right].index(s["answer_pairs"][t["id"]]) for t in left]
            a=dict(matches=s["answer_pairs"])
        else:
            q["answers"]=s["accepted_answers"]
            a=dict(text_answer=q["answers"][0])
        if not grade_saved(s,a)[0]: raise ValueError("Answer key failed")
        questions[e.lesson_id].append(q)
    vocabulary=lesson_vocabulary(db,list(db.scalars(select(Lesson.id))))
    for lid, words in vocabulary.items():
        sections[lid].append(["Vocabulary","\n".join(w["lemma"]+" — "+w["translation"] for w in words)])
    for lid, turn in db.execute(select(LessonDialogue.lesson_id, DialogueTurn).join(
            DialogueTurn,DialogueTurn.dialogue_id==LessonDialogue.dialogue_id).order_by(DialogueTurn.sequence_order)):
        sections[lid].append([turn.speaker_label,turn.french_text+"\n"+turn.english_translation])
    for lesson in db.scalars(select(Lesson).join(Unit).order_by(Unit.sequence_order,Lesson.sequence_order,Lesson.slug)):
        groups[lesson.difficulty_level]["lessons"].append(dict(title=lesson.title,summary=lesson.description,sections=sections[lesson.id],questions=questions[lesson.id]))
    for l,g in groups.items():
        rows=g["lessons"]
        print(l,len(rows),sum(len(r["questions"]) for r in rows),len(g["chats"]))
    rows=[r for g in groups.values() for r in g["lessons"]]
    if (len(rows),sum(len(r["questions"]) for r in rows),sum(not r["questions"] for r in rows))!=(317,892,118):
        raise ValueError("Unexpected curriculum totals")
    raw=json.dumps(groups,ensure_ascii=False,separators=(",",":")).encode()
    (ROOT/"guest/catalog.json").write_bytes(raw)
    print(hashlib.sha256(raw).hexdigest())
