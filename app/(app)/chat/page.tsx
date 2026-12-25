"use client";

import { ChatPanel } from "@/components/ChatPanel";
import { useDashboard } from "@/components/useDashboard";

export default function ChatPage() {
  const { data } = useDashboard<any>();
  return (
    <>
      <h2>Chat</h2>
      <ChatPanel assistantName={data?.branding?.assistantName ?? "Overwatch"} />
    </>
  );
}
