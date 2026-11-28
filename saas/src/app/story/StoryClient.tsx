"use client";
import dynamic from "next/dynamic";

// Web Audio and the frame clock only run in the browser, so the deck loads client-side.
const Deck = dynamic(() => import("./Deck"), { ssr: false, loading: () => <div style={{ position: "fixed", inset: 0, background: "#07074e" }} /> });

export default function StoryClient() {
  return <Deck />;
}
