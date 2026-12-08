// What the business typed in the list's search box. It matches the name
// anywhere; when it looks like (part of) a phone number, it also matches the
// end of the number, so "0123" or "(415) 555-0123" find +14155550123.
export class CallerProfileSearch {
  public readonly text: string;
  // Null when the search isn't a number.
  public readonly numberDigits: string | null;

  constructor(search: string) {
    this.text = search.trim();
    const isNumber = /^[\d\s+().-]+$/.test(this.text);
    const digits = this.text.replace(/\D/g, '');
    this.numberDigits = isNumber && digits ? digits : null;
  }
}
