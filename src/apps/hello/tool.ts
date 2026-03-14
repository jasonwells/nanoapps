import { defineApp } from "../../define-app.ts";

export default defineApp({
  name: "hello",
  title: "Hello",
  description: "A simple hello world nanoapps demo.",
  handler: async () => {
    const time = new Date().toISOString();
    return `Hello from nanoapps! Server time: ${time}`;
  },
});
