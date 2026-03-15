import { defineApp } from "../../define-app.ts";

export default defineApp({
	name: "guid",
	title: "GUID Generator",
	description: "Generate a random GUID/UUID v4.",
	handler: async () => crypto.randomUUID(),
});
