import { Nanoapp } from "../../../ui.ts";

const app = new Nanoapp({ name: "Kanban Board", version: "0.1.0" });

const badge = document.getElementById("status-badge") as HTMLElement;
const statusLabel = document.getElementById("status-label") as HTMLElement;
const taskInput = document.getElementById("task-input") as HTMLInputElement;
const addBtn = document.getElementById("add-btn") as HTMLButtonElement;
const messageEl = document.getElementById("message") as HTMLElement;
const expandBtn = document.getElementById("expand-btn") as HTMLButtonElement;
const expandLabel = document.getElementById("expand-label") as HTMLElement;

const COLUMNS = ["todo", "in-progress", "done"];

interface Task {
	id: string;
	title: string;
	column: string;
}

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
				leftBtn.textContent = "←";
				leftBtn.title = `Move to ${COLUMNS[colIdx - 1]}`;
				leftBtn.addEventListener("click", () =>
					moveTask(task.id, COLUMNS[colIdx - 1]),
				);
				actions.appendChild(leftBtn);
			}
			if (colIdx < COLUMNS.length - 1) {
				const rightBtn = document.createElement("button");
				rightBtn.className = "task-btn";
				rightBtn.textContent = "→";
				rightBtn.title = `Move to ${COLUMNS[colIdx + 1]}`;
				rightBtn.addEventListener("click", () =>
					moveTask(task.id, COLUMNS[colIdx + 1]),
				);
				actions.appendChild(rightBtn);
			}

			const deleteBtn = document.createElement("button");
			deleteBtn.className = "task-btn task-btn-delete";
			deleteBtn.textContent = "×";
			deleteBtn.title = "Delete task";
			deleteBtn.addEventListener("click", () => deleteTask(task.id));
			actions.appendChild(deleteBtn);

			card.appendChild(actions);
			list.appendChild(card);
		}
	}
}

function setMessage(text: string) {
	messageEl.textContent = text;
}

async function addTask() {
	const title = taskInput.value.trim();
	if (!title) return;
	taskInput.value = "";

	const result = await app.callTool("kanban_add_task", { title });
	const data = result.data as Record<string, unknown> | null;
	if (data?.error) {
		setMessage(data.error as string);
		return;
	}
	if (data?.board) renderBoard(data.board as Record<string, Task[]>);
	setMessage(`Added "${title}"`);
}

async function moveTask(taskId: string, toColumn: string) {
	const result = await app.callTool("kanban_move_task", {
		task_id: taskId,
		to_column: toColumn,
	});
	const data = result.data as Record<string, unknown> | null;
	if (data?.error) {
		setMessage(data.error as string);
		return;
	}
	if (data?.board) renderBoard(data.board as Record<string, Task[]>);
	setMessage("Task moved");
}

async function deleteTask(taskId: string) {
	const result = await app.callTool("kanban_delete_task", { task_id: taskId });
	const data = result.data as Record<string, unknown> | null;
	if (data?.error) {
		setMessage(data.error as string);
		return;
	}
	if (data?.board) renderBoard(data.board as Record<string, Task[]>);
	setMessage("Task deleted");
}

app.onToolResult((result) => {
	const data = result.data as Record<string, unknown> | null;
	if (!data?.board) return;
	renderBoard(data.board as Record<string, Task[]>);
	if (data.action) setMessage(`Task ${data.action}`);
});

addBtn.addEventListener("click", addTask);
taskInput.addEventListener("keydown", (e) => {
	if (e.key === "Enter") addTask();
});

function syncDisplayMode(mode: string | undefined) {
	const m = mode ?? "inline";
	document.documentElement.dataset.displayMode = m;
	expandLabel.textContent = m === "fullscreen" ? "Collapse" : "Expand";
}

expandBtn.addEventListener("click", () => {
	const target =
		app.context.displayMode === "fullscreen" ? "inline" : "fullscreen";
	app.requestDisplayMode(target);
});

app.onContextChange((ctx) => syncDisplayMode(ctx.displayMode));

async function loadBoard() {
	const result = await app.callTool("kanban_list_tasks");
	const data = result.data as Record<string, unknown> | null;
	if (data?.board) renderBoard(data.board as Record<string, Task[]>);
}

app.ready.then(() => {
	syncDisplayMode(app.context.displayMode);
	expandBtn.hidden = false;
	loadBoard();
});
badge.classList.add("connected");
statusLabel.textContent = "Connected";
setMessage("Add a task to get started");
