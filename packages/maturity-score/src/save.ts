// What a reader of the scores imports: the save file's format, and who meets a quest. No game is
// played, and nothing here touches a disk or a network.
export { parseSave, subjectsMeeting } from "./application/read-save";
export type { Save, SavedSubject } from "./ports/save.port";
export type { QuestResult } from "./domain/game";
