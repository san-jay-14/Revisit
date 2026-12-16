const REQUIRED = "This field is required";

/** What a number field asks for, by field name. Fields not listed here get "a number". */
const NUMBER_NOUNS: Record<string, string> = {
  timeMinutes: "a number of minutes",
};

type Rewrite = (match: RegExpMatchArray, field: string) => string;

// Zod's wording is the left side. Anything that does not match is already written for people and is left alone.
const REWRITES: [RegExp, Rewrite][] = [
  [/^Too small: expected string to have >=1 characters$/, () => REQUIRED],
  [/^Too small: expected string to have >=(\d+) characters$/, (m) => `Use at least ${m[1]} characters`],
  [/^Too big: expected string to have <=(\d+) characters$/, (m) => `Use at most ${m[1]} characters`],
  [/^Too small: expected number to be >=(\d+)$/, (m, field) => `Enter ${numberNoun(field)}, at least ${m[1]}`],
  [/^Too big: expected number to be <=(\d+)$/, (m, field) => `Enter ${numberNoun(field)}, at most ${m[1]}`],
  [/^Too big: expected array to have <=(\d+) items$/, (m) => `Use at most ${m[1]} items`],
  [/^Invalid input: expected int, received number$/, () => "Enter a whole number"],
  [/^Invalid input: expected number, received (NaN|null|undefined)$/, (_m, field) => `Enter ${numberNoun(field)}`],
  [/^Invalid input: expected \w+, received (null|undefined)$/, () => REQUIRED],
  [/^Invalid input: expected \w+, received \w+$/, () => "Check this value and try again"],
  [/^Invalid option: expected one of .+$/, () => "Choose one of the options"],
  [/^Invalid email( address)?$/, () => "Enter a valid email address"],
];

/** The last part of a detail path: "firstAttempt.timeMinutes" is "timeMinutes". */
function fieldName(path: string): string {
  return path.split(".").at(-1) ?? path;
}

function numberNoun(field: string): string {
  return NUMBER_NOUNS[field] ?? "a number";
}

/** Turns a server or Zod validation message into plain language for the field at `path`. */
export function plainMessage(message: string, path: string): string {
  const field = fieldName(path);
  for (const [pattern, rewrite] of REWRITES) {
    const match = message.match(pattern);
    if (match) return rewrite(match, field);
  }
  return message;
}
