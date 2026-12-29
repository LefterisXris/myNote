// Εικονίδιο σημειώσεων γραμμής: συννεφάκι σχολίου με κείμενο.
const PATHS =
  '<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path d="M7.5 9.5h9M7.5 13h6"/>';

/** Το ίδιο εικονίδιο ως κείμενο HTML, για τα στοιχεία που φτιάχνει ο editor εκτός React. */
export const NOTE_ICON_HTML = `<svg class="note-icon" viewBox="0 0 24 24" aria-hidden="true">${PATHS}</svg>`;

export function NoteIcon() {
  return <svg className="note-icon" viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: PATHS }} />;
}
