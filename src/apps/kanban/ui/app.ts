import {
	App,
	applyDocumentTheme,
	applyHostFonts,
	applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "Kanban Board", version: "0.1.0" });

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
const taskInput = document.getElementById("task-input") as HTMLInputElement;
const addBtn = document.getElementById("add-btn") as HTMLButtonElement;
const messageEl = document.getElementById("message") as HTMLElement;

const COLUMNS = ["todo", "in-progress", "done"];

interface Task {
	id: string;
	title: string;
	column: string;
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

/* ===== Render board ===== */
function renderBoard(board: Record<string, Task[]>) {
	for (const col of COLUMNS) {
		const list = document.getElementById(`list-${col}`);
		if (!list) continue;
		list.innerHTML = "";

		const tasks = (board[col] || []) as Task[];
		for (const task of tasks) {
			const card = document.createElement("div");
			card.className = "task-card";

			const titleEl = document.createElement("span");
			titleEl.className = "task-title";
			titleEl.textContent = task.title;
			card.appendChild(titleEl);

			const actions = document.createElement("div");
			actions.className = "task-actions";

			const colIdx = COLUMNS.indexOf(task.column);
			if (colIdx > 0) {
				const leftBtn = document.createElement("button");
				leftBtn.className = "task-btn";
				leftBtn.textContent = "\u2190";
				leftBtn.title = `Move to ${COLUMNS[colIdx - 1]}`;
				leftBtn.addEventListener("click", () =>
					moveTask(task.id, COLUMNS[colIdx - 1]),
				);
				actions.appendChild(leftBtn);
			}
			if (colIdx < COLUMNS.length - 1) {
				const rightBtn = document.createElement("button");
				rightBtn.className = "task-btn";
				rightBtn.textContent = "\u2192";
				rightBtn.title = `Move to ${COLUMNS[colIdx + 1]}`;
				rightBtn.addEventListener("click", () =>
					moveTask(task.id, COLUMNS[colIdx + 1]),
				);
				actions.appendChild(rightBtn);
			}

			const deleteBtn = document.createElement("button");
			deleteBtn.className = "task-btn task-btn-delete";
			deleteBtn.textContent = "\u00d7";
			deleteBtn.title = "Delete task";
			deleteBtn.addEventListener("click", () => deleteTask(task.id));
			actions.appendChild(deleteBtn);

			card.appendChild(actions);
			list.appendChild(card);
		}
	}
}

/* ===== Status message ===== */
function setMessage(text: string) {
	messageEl.textContent = text;
}

/* ===== Tool calls ===== */
async function addTask() {
	const title = taskInput.value.trim();
	if (!title) return;
	taskInput.value = "";

	const result = await app.callServerTool({
		name: "kanban_add_task",
		arguments: { title },
	});

	const data = parseResult(result);
	if (data?.error) {
		setMessage(data.error as string);
		return;
	}
	if (data?.board) renderBoard(data.board as Record<string, Task[]>);
	setMessage(`Added "${title}"`);
}

async function moveTask(taskId: string, toColumn: string) {
	const result = await app.callServerTool({
		name: "kanban_move_task",
		arguments: { task_id: taskId, to_column: toColumn },
	});

	const data = parseResult(result);
	if (data?.error) {
		setMessage(data.error as string);
		return;
	}
	if (data?.board) renderBoard(data.board as Record<string, Task[]>);
	setMessage("Task moved");
}

async function deleteTask(taskId: string) {
	const result = await app.callServerTool({
		name: "kanban_delete_task",
		arguments: { task_id: taskId },
	});

	const data = parseResult(result);
	if (data?.error) {
		setMessage(data.error as string);
		return;
	}
	if (data?.board) renderBoard(data.board as Record<string, Task[]>);
	setMessage("Task deleted");
}

/* ===== Handle externally-triggered tool results ===== */
app.ontoolresult = (result: {
	content?: { type: string; text?: string }[];
}) => {
	const data = parseResult(result);
	if (!data?.board) return;
	renderBoard(data.board as Record<string, Task[]>);
	if (data.action) setMessage(`Task ${data.action}`);
};

/* ===== Event listeners ===== */
addBtn.addEventListener("click", addTask);
taskInput.addEventListener("keydown", (e) => {
	if (e.key === "Enter") addTask();
});

/* ===== Init ===== */
async function loadBoard() {
	const result = await app.callServerTool({
		name: "kanban_list_tasks",
		arguments: {},
	});
	const data = parseResult(result);
	if (data?.board) renderBoard(data.board as Record<string, Task[]>);
}

app.connect().then(() => {
	applyHostContext(app.getHostContext());
	loadBoard();
});
badge.classList.add("connected");
statusLabel.textContent = "Connected";
setMessage("Add a task to get started");
