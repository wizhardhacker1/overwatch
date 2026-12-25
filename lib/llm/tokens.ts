import { encode, encodeChat } from "gpt-tokenizer/encoding/o200k_base";
import type { ChatMessage } from "../types";

export const TOKENIZER_NAME = "o200k_base";

export function countTextTokens(text: string): number {
  return encode(text).length;
}

export function countChatTokens(messages: ChatMessage[]): number {
  return encodeChat(
    messages.map((message) => ({ role: message.role, content: message.content })),
    "gpt-4o",
  ).length;
}
