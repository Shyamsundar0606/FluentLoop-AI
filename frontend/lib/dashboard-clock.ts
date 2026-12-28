export function clockAnswer(query: string, now = new Date()) {
  const q = query.toLowerCase().replace(/[’']/g, "").replace(/[-?!.,]/g, " ").trim().replace(/\s+/g," ");
  const time = /^(?:what(?:s| is)? (?:the )?(?:current )?time(?: is it)?(?: now| right now)?|time|quelle heure est il|il est quelle heure)$/.test(q);
  const date = /^(?:what(?:s| is)? (?:the )?(?:day|date)(?: is it| is)?(?: today)?|(?:what(?:s| is) )?todays date|date|day|quel jour sommes nous|on est quel jour|quelle est la date(?: aujourdhui)?)$/.test(q);
  if (!time && !date) return null;
  const format: Intl.DateTimeFormatOptions = time
    ? {hour:"2-digit", minute:"2-digit"} : {dateStyle:"full"};
  return time
    ? "It’s " + now.toLocaleTimeString("en-US", format) + ".\nIl est " + now.toLocaleTimeString("fr-FR", format).replace(":", " h ") + "."
    : "Today is " + now.toLocaleDateString("en-US", format) + ".\nNous sommes le " + now.toLocaleDateString("fr-FR", format) + ".";
}
