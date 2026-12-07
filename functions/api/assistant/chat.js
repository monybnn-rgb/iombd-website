// POST /api/assistant/chat — তলাবা ক্যাম্পাসের AI সহকারী।
// লগইন করা ছাত্র/শিক্ষক/অ্যাডমিন নিজের প্যানেল থেকে প্রশ্ন করে; উত্তর
// আসে শুধু তার দেখার মতো তথ্য দিয়ে (functions/api/_lib/assistant.js)।
// Read-only: কিছু বদলায় না, চ্যাটের ইতিহাস জমা হয় না।
// মডেল: Cloudflare Workers AI (env.AI binding — Pages প্রজেক্টে `AI`
// নামে Workers AI binding লাগে; না থাকলে "এখনো চালু হয়নি" ফেরত যায়)।
import { handleChat } from '../_lib/assistant.js';

export async function onRequestPost(context) {
  return handleChat(context);
}
