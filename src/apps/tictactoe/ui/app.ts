import {
	App,
	applyDocumentTheme,
	applyHostFonts,
	applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "Tic-Tac-Toe", version: "0.1.0" });

/* ===== Host theme ===== */
function applyHostContext(ctx: ReturnType<typeof app.getHostContext>) {
	if (!ctx) return;
	if (ctx.theme) applyDocumentTheme(ctx.theme);
	if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
	if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

app.onhostcontextchanged = applyHostContext;

/* ===== DOM refs ===== */
const badge = document.getElementById("status-badge") as HTMLElement;
const statusLabel = document.getElementById("status-label") as HTMLElement;
const boardEl = document.getElementById("board") as HTMLElement;
const messageEl = document.getElementById("message") as HTMLElement;
const newGameBtn = document.getElementById("new-game-btn") as HTMLButtonElement;
const scoreXEl = document.getElementById("score-x") as HTMLElement;
const scoreDrawEl = document.getElementById("score-draw") as HTMLElement;
const scoreOEl = document.getElementById("score-o") as HTMLElement;

const cells = [...boardEl.querySelectorAll<HTMLButtonElement>(".cell")];

/* ===== State ===== */
let board: string[] = ["", "", "", "", "", "", "", "", ""];
let gameActive = false;
let waiting = false;
const score = { x: 0, o: 0, draw: 0 };

const WINS = [
	[0, 1, 2],
	[3, 4, 5],
	[6, 7, 8],
	[0, 3, 6],
	[1, 4, 7],
	[2, 5, 8],
	[0, 4, 8],
	[2, 4, 6],
];

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/* ===== SVG piece creation ===== */
const NS = "http://www.w3.org/2000/svg";

function createXSvg(): SVGSVGElement {
	const svg = document.createElementNS(NS, "svg");
	svg.setAttribute("viewBox", "0 0 100 100");
	svg.classList.add("piece", "piece-x");
	svg.style.transform = `rotate(${(Math.random() - 0.5) * 8}deg)`;

	for (const [x1, y1, x2, y2] of [
		[26, 26, 74, 74],
		[74, 26, 26, 74],
	]) {
		const line = document.createElementNS(NS, "line");
		line.setAttribute("x1", String(x1));
		line.setAttribute("y1", String(y1));
		line.setAttribute("x2", String(x2));
		line.setAttribute("y2", String(y2));
		line.setAttribute("stroke", "currentColor");
		line.setAttribute("stroke-width", "7");
		line.setAttribute("stroke-linecap", "round");
		line.classList.add("brush-stroke");
		line.style.setProperty("--len", "68");
		svg.append(line);
	}

	return svg;
}

function createOSvg(): SVGSVGElement {
	const svg = document.createElementNS(NS, "svg");
	svg.setAttribute("viewBox", "0 0 100 100");
	svg.classList.add("piece", "piece-o");
	svg.style.transform = `rotate(${(Math.random() - 0.5) * 8}deg)`;

	const circle = document.createElementNS(NS, "circle");
	circle.setAttribute("cx", "50");
	circle.setAttribute("cy", "50");
	circle.setAttribute("r", "28");
	circle.setAttribute("stroke", "currentColor");
	circle.setAttribute("stroke-width", "7");
	circle.setAttribute("stroke-linecap", "round");
	circle.setAttribute("fill", "none");
	circle.classList.add("brush-stroke");
	circle.style.setProperty("--len", "176");

	svg.append(circle);
	return svg;
}

function renderPiece(index: number, mark: "X" | "O") {
	const cell = cells[index];
	cell.classList.add("occupied");
	cell.append(mark === "X" ? createXSvg() : createOSvg());
}

/* ===== Parse server JSON from MCP result ===== */
function parseResult(result: {
	content?: { type: string; text?: string }[];
}): Record<string, unknown> | null {
	const text = result.content?.find((c) => c.type === "text")?.text;
	if (!text) return null;
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

/* ===== Win detection (for UI highlighting) ===== */
function findWinLine(b: string[]): number[] | null {
	for (const [a, bb, c] of WINS) {
		if (b[a] && b[a] === b[bb] && b[bb] === b[c]) return [a, bb, c];
	}
	return null;
}

/* ===== UI helpers ===== */
function setMessage(text: string, thinking = false) {
	messageEl.textContent = text;
	messageEl.classList.toggle("thinking", thinking);
	messageEl.classList.remove("highlight");
}

function updateScore() {
	scoreXEl.textContent = String(score.x);
	scoreOEl.textContent = String(score.o);
	scoreDrawEl.textContent = String(score.draw);
}

function handleGameOver(status: string) {
	gameActive = false;
	newGameBtn.classList.add("attention");

	const winLine = findWinLine(board);
	if (winLine) {
		for (let i = 0; i < 9; i++) {
			if (winLine.includes(i)) {
				cells[i].classList.add("win-cell");
			} else if (board[i]) {
				cells[i].classList.add("fade-cell");
			}
		}
	} else {
		for (let i = 0; i < 9; i++) {
			if (board[i]) cells[i].classList.add("fade-cell");
		}
	}

	if (status === "x_wins") {
		score.x++;
		messageEl.classList.add("highlight");
	} else if (status === "o_wins") {
		score.o++;
		messageEl.classList.add("highlight");
	} else {
		score.draw++;
	}

	updateScore();
}

/* ===== Cell click handler ===== */
async function handleCellClick(index: number) {
	if (!gameActive || waiting || board[index] !== "") return;
	waiting = true;

	// Render X immediately (visual-only, board state sent pre-move)
	renderPiece(index, "X");
	setMessage("Thinking\u2026", true);

	const result = await app.callServerTool({
		name: "tictactoe",
		arguments: { action: "move", board, position: index },
	});

	const data = parseResult(result);
	if (!data || data.error) {
		setMessage((data?.error as string) || "Something went wrong.");
		cells[index].querySelector("svg")?.remove();
		cells[index].classList.remove("occupied");
		waiting = false;
		return;
	}

	board = data.board as string[];
	setMessage(data.message as string);

	if (typeof data.serverMove === "number") {
		await wait(350);
		renderPiece(data.serverMove, "O");
	}

	if (data.status !== "playing") {
		setMessage(data.message as string);
		handleGameOver(data.status as string);
	}

	waiting = false;
}

/* ===== New game ===== */
async function startNewGame() {
	for (const cell of cells) {
		cell.innerHTML = "";
		cell.classList.remove("occupied", "win-cell", "fade-cell");
	}
	newGameBtn.classList.remove("attention");
	board = ["", "", "", "", "", "", "", "", ""];
	gameActive = true;
	waiting = false;

	const result = await app.callServerTool({
		name: "tictactoe",
		arguments: { action: "new_game" },
	});

	const data = parseResult(result);
	setMessage((data?.message as string) || "Your move.");
}

/* ===== Event listeners ===== */
for (const cell of cells) {
	cell.addEventListener("click", () => {
		handleCellClick(Number(cell.dataset.index));
	});
}

newGameBtn.addEventListener("click", startNewGame);

/* ===== Handle externally-triggered tool results ===== */
app.ontoolresult = (result: {
	content?: { type: string; text?: string }[];
}) => {
	const data = parseResult(result);
	if (!data?.board) return;

	board = data.board as string[];
	for (let i = 0; i < 9; i++) {
		cells[i].innerHTML = "";
		cells[i].classList.remove("occupied", "win-cell", "fade-cell");
		if (board[i] === "X") renderPiece(i, "X");
		else if (board[i] === "O") renderPiece(i, "O");
	}
	setMessage((data.message as string) || "");
	if (data.status !== "playing") {
		handleGameOver(data.status as string);
	} else {
		gameActive = true;
	}
};

/* ===== Init ===== */
app.connect().then(() => applyHostContext(app.getHostContext()));
badge.classList.add("connected");
statusLabel.textContent = "Connected";
startNewGame();
