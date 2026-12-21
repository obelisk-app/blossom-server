export const languages = { en: "English", es: "Español", pt: "Português" };
export type Language = keyof typeof languages;
export function chooseLocale(explicit?: string, accept = ""): Language {
  if (explicit && Object.hasOwn(languages, explicit)) {
    return explicit as Language;
  }
  const preferences = accept.toLowerCase().split(",").map((part) => {
    const [name, quality] = part.trim().split(/;\s*q=/);
    return { lang: name.split("-")[0], weight: Number(quality ?? 1) };
  }).filter(({ lang, weight }) =>
    weight > 0 && weight <= 1 && Object.hasOwn(languages, lang)
  );
  return (preferences.sort((a, b) => b.weight - a.weight)[0]
    ?.lang as Language) ?? "en";
}
export function bytes(value: number, lang: Language): string {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const n = Math.min(
    units.length - 1,
    Math.floor(Math.log2(Math.max(1, value)) / 10),
  );
  return `${
    (value / 1024 ** n).toLocaleString(lang, { maximumFractionDigits: 2 })
  } ${units[n]}`;
}
