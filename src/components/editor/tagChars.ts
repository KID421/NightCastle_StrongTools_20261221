/** 標籤可以用的字：中英數、底線、連字號（不含空白與標點，避免吃到句子） */
export const TAG_CHARS = '[^\\s#@.,!?;:()\\[\\]{}<>"\'`，。！？、；：（）「」『』《》【】]'
const TAG_BODY = new RegExp(`^${TAG_CHARS}{1,40}$`)
export const isValidTag = (t: string) => TAG_BODY.test(t)
