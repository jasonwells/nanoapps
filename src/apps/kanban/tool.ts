import { z } from "zod";
import { defineApp } from "../../define-app.ts";

interface Task {
	id: string;
	title: string;
	column: string;
}

const COLUMNS = ["todo", "in-progress", "done"] as const;
const tasks: Task[] = [];
let nextId = 1;

function boardState() {
	const board: Record<string, Task[]> = {};
	for (const col of COLUMNS) {
		board[col] = tasks.filter((t) => t.column === col);
	}
	return { columns: COLUMNS, board };
}

function respond(extra: Record<string, unknown> = {}) {
	const payload = { ...boardState(), ...extra };
	return {
		structuredContent: payload,
		content: [{ type: "text" as const, text: JSON.stringify(payload) }],
	};
}

export default defineApp({
	name: "kanban",
	title: "Kanban Board",
	mimeType: "text/html+skybridge",
	widgetPrefersBorder: true,
	widgetAccessible: true,
	tools: [
		{
			name: "list_tasks",
			description: "List all tasks on the kanban board",
			handler: async () => respond(),
		},
		{
			name: "add_task",
			description: "Add a new task to the kanban board",
			inputSchema: {
				title: z.string().describe("Task title"),
				column: z
					.enum(["todo", "in-progress", "done"])
					.optional()
					.describe("Column to add the task to (default: todo)"),
			},
			handler: async (args) => {
				const title = args.title as string;
				const column = (args.column as string) || "todo";
				const task: Task = { id: String(nextId++), title, column };
				tasks.push(task);
				return respond({ action: "added", task });
			},
		},
		{
			name: "move_task",
			description: "Move a task to a different column",
			inputSchema: {
				task_id: z.string().describe("ID of the task to move"),
				to_column: z
					.enum(["todo", "in-progress", "done"])
					.describe("Target column"),
			},
			handler: async (args) => {
				const taskId = args.task_id as string;
				const toColumn = args.to_column as string;
				const task = tasks.find((t) => t.id === taskId);
				if (!task) return respond({ error: "Task not found" });
				task.column = toColumn;
				return respond({ action: "moved", task });
			},
		},
		{
			name: "delete_task",
			description: "Delete a task from the kanban board",
			inputSchema: {
				task_id: z.string().describe("ID of the task to delete"),
			},
			handler: async (args) => {
				const taskId = args.task_id as string;
				const idx = tasks.findIndex((t) => t.id === taskId);
				if (idx === -1) return respond({ error: "Task not found" });
				const [removed] = tasks.splice(idx, 1);
				return respond({ action: "deleted", task: removed });
			},
		},
	],
});
