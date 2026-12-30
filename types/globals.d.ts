interface Window {
	markdownToNodes(markdown: string): DocumentFragment;
}
/** The object model of the open editor. It exists only inside callCommand and differs for each editor. */
declare var Api: any;
