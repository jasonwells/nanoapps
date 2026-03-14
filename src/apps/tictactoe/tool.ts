import { z } from "zod";
import { defineApp } from "../../define-app.ts";

type Cell = "X" | "O" | "";
type Board = [Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell];

const WINS = [
	[0, 1, 2],
	[3, 4, 5],
	[6, 7, 8],
	[0, 3, 6],
	[1, 4, 7],
	[2, 5, 8],
	[0, 4, 8],
	[2, 4, 6],
] as const;

function checkWinner(board: Board): "X" | "O" | null {
	for (const [a, b, c] of WINS) {
		if (board[a] && board[a] === board[b] && board[b] === board[c]) {
			return board[a] as "X" | "O";
		}
	}
	return null;
}

function isFull(board: Board): boolean {
	return board.every((c) => c !== "");
}

function minimax(board: Board, isMaximizing: boolean): number {
	const winner = checkWinner(board);
	if (winner === "O") return 10;
	if (winner === "X") return -10;
	if (isFull(board)) return 0;

	if (isMaximizing) {
		let best = -Infinity;
		for (let i = 0; i < 9; i++) {
			if (board[i] === "") {
				board[i] = "O";
				best = Math.max(best, minimax(board, false));
				board[i] = "";
			}
		}
		return best;
	}

	let best = Infinity;
	for (let i = 0; i < 9; i++) {
		if (board[i] === "") {
			board[i] = "X";
			best = Math.min(best, minimax(board, true));
			board[i] = "";
		}
	}
	return best;
}

function findBestMove(board: Board): number {
	let bestScore = -Infinity;
	let bestMove = -1;
	for (let i = 0; i < 9; i++) {
		if (board[i] === "") {
			board[i] = "O";
			const score = minimax(board, false);
			board[i] = "";
			if (score > bestScore) {
				bestScore = score;
				bestMove = i;
			}
		}
	}
	return bestMove;
}

function emptyBoard(): Board {
	return ["", "", "", "", "", "", "", "", ""];
}

export default defineApp({
	name: "tictactoe",
	title: "Tic-Tac-Toe",
	description:
		"Play tic-tac-toe against the server. You are X, the server is O.",
	inputSchema: {
		action: z.enum(["move", "new_game"]).describe("Action to perform"),
		board: z
			.array(z.string())
			.optional()
			.describe('Current board state — 9 cells of "X", "O", or ""'),
		position: z
			.number()
			.optional()
			.describe("Cell index (0-8) for the player move"),
	},
	handler: async (args) => {
		const action = args.action as string;

		if (action === "new_game") {
			return JSON.stringify({
				board: emptyBoard(),
				status: "playing",
				message: "New game! You are X — make your move.",
			});
		}

		const rawBoard = args.board as string[];
		const position = args.position as number;

		if (
			!Array.isArray(rawBoard) ||
			rawBoard.length !== 9 ||
			typeof position !== "number" ||
			position < 0 ||
			position > 8
		) {
			return JSON.stringify({ error: "Invalid move parameters." });
		}

		const board = [...rawBoard] as Board;

		if (board[position] !== "") {
			return JSON.stringify({ error: "That cell is already taken." });
		}

		// Player move
		board[position] = "X";

		let winner = checkWinner(board);
		if (winner === "X") {
			return JSON.stringify({
				board,
				status: "x_wins",
				message: "You win! Impressive.",
			});
		}
		if (isFull(board)) {
			return JSON.stringify({
				board,
				status: "draw",
				message: "It's a draw!",
			});
		}

		// Server move
		const serverMove = findBestMove(board);
		board[serverMove] = "O";

		winner = checkWinner(board);
		if (winner === "O") {
			return JSON.stringify({
				board,
				status: "o_wins",
				serverMove,
				message: "Server wins! Better luck next time.",
			});
		}
		if (isFull(board)) {
			return JSON.stringify({
				board,
				status: "draw",
				serverMove,
				message: "It's a draw!",
			});
		}

		return JSON.stringify({
			board,
			status: "playing",
			serverMove,
			message: "Your turn.",
		});
	},
});
