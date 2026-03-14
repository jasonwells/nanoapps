import {
	App,
	applyDocumentTheme,
	applyHostFonts,
	applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "Hello Nanoapp", version: "0.1.0" });

function applyHostContext(ctx: ReturnType<typeof app.getHostContext>) {
	if (!ctx) return;
	if (ctx.theme) applyDocumentTheme(ctx.theme);
	if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
	if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

app.onhostcontextchanged = applyHostContext;

const badge = document.getElementById("status-badge") as HTMLElement;
const statusLabel = document.getElementById("status-label") as HTMLElement;
const timeValue = document.getElementById("time-value") as HTMLElement;
const btn = document.getElementById("ping-btn") as HTMLButtonElement;

// Track pointer for ripple effect
btn.addEventListener("pointermove", (e) => {
	const rect = btn.getBoundingClientRect();
	btn.style.setProperty(
		"--x",
		`${((e.clientX - rect.left) / rect.width) * 100}%`,
	);
	btn.style.setProperty(
		"--y",
		`${((e.clientY - rect.top) / rect.height) * 100}%`,
	);
});

function showTime(iso: string) {
	timeValue.textContent = iso;
	timeValue.classList.add("fresh");
	setTimeout(() => timeValue.classList.remove("fresh"), 1200);
}

function setConnected() {
	badge.classList.add("connected");
	statusLabel.textContent = "Connected";
	btn.disabled = false;
}

app.connect().then(() => applyHostContext(app.getHostContext()));

function handleResult(result: { content?: { type: string; text?: string }[] }) {
	const text = result.content?.find((c) => c.type === "text");
	const match = text?.text?.match(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/);
	if (match) showTime(match[0]);
}

app.ontoolresult = handleResult;

btn.addEventListener("click", async () => {
	btn.classList.add("loading");
	btn.disabled = true;

	handleResult(await app.callServerTool({ name: "hello", arguments: {} }));

	btn.classList.remove("loading");
	btn.disabled = false;
});

setConnected();
