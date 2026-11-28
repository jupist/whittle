import Game from "@/components/Game";
import { getActivePuzzle, toPublic } from "@/lib/puzzles";

// Re-render on every request so the board rolls over at UTC midnight.
export const dynamic = "force-dynamic";

export default function Page() {
  return <Game puzzle={toPublic(getActivePuzzle())} />;
}
