import type { Metadata } from "next";
import StoryClient from "./StoryClient";

export const metadata: Metadata = { title: "Meet Sam · the problem", description: "A 40-second story about a small business owner, for the hackathon problem statement." };

export default function StoryPage() {
  return <StoryClient />;
}
