const rules = new Intl.PluralRules("ru");

function count(n: number, one: string, few: string, many: string) {
  const form = rules.select(n);
  return `${n} ${form === "one" ? one : form === "few" ? few : many}`;
}

export const caps = (n: number) => count(n, "кэпс", "кэпса", "кэпсов");
export const points = (n: number) => count(n, "очко", "очка", "очков");
export const cards = (n: number) => count(n, "новая карточка", "новые карточки", "новых карточек");
export const races = (n: number) => count(n, "гонка", "гонки", "гонок");
