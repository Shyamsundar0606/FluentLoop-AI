'use client';
import { ProtectedPage } from '@/components/auth-provider';
import { LearningTabs } from '@/components/learning-tabs';
import { useLearningContext } from '@/lib/use-learning-context';
import { PracticeOptions } from '@/components/practice-options';

export default function PracticePage() { return <ProtectedPage><Practice /></ProtectedPage>; }

function Practice() {
  const level = useLearningContext().level.toUpperCase();
  return <main className="mx-auto max-w-5xl px-5 py-8">
    <LearningTabs /><p className="text-violet-700">{level}</p>
    <h1 className="mt-2 text-3xl font-bold">A little practice, every day</h1>
    <p className="mt-3 text-slate-600">Choose one skill. Focused practice saves your answers separately from full lesson completion.</p>
    <PracticeOptions />
  </main>;
}
