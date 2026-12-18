import { buildCatalog } from "../lib/exam-catalog";

// The items and the list of exams, as a plain file the Exams page loads (kept offline with the other pages).
export async function GET() {
  const { lessons, items, exams } = await buildCatalog();
  return new Response(JSON.stringify({ lessons, items, exams }), { headers: { "Content-Type": "application/json" } });
}
