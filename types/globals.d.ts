interface Window {
	AnswerText: { webAddress(raw: string): string; textOnly(answer: string): string; parse(source: string): any[]; draw(blocks: any[]): DocumentFragment; plain(blocks: any[]): string };
}
/** The object model of the open editor. It exists only inside callCommand and differs for each editor. */
declare var Api: any;
