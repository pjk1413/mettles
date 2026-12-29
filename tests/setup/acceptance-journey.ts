import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { sitesOrigin } from "./sites-browser";

export const alphaSite = sitesOrigin + "/app/sites/alpha.example";
const tasks = { "x-tasks-token": "test-tasks-token-at-least-32-characters-ok" };

export async function setFixture(request: APIRequestContext, path: string, data?: string) {
  const response = await request.post("http://127.0.0.1:4413" + path, {
    headers: { "x-checker-token": "test-checker-token-at-least-32-characters" }, data,
  });
  expect(response.status(), path).toBe(204);
}

export async function tick(request: APIRequestContext) {
  const response = await request.post("http://localhost:4411/tick", { headers: tasks });
  expect(response.status()).toBe(200);
}

type Message = { to: string; subject: string; text: string; html: string };

export async function messages(address: string) {
  const directory = process.env.METTLES_E2E_MAIL!;
  const files = (await readdir(directory)).filter(file => file.endsWith(".json"));
  const mail = await Promise.all(files.map(async file => JSON.parse(await readFile(join(directory, file), "utf8")) as Message));
  return mail.filter(message => message.to === address);
}

export async function enableEmail(page: Page, address: string) {
  const settings = sitesOrigin + "/app/settings/alerts";
  await page.goto(settings);
  await page.getByRole("checkbox", { name: "Security header changes" }).check();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status")).toHaveText("Alert settings saved.");
  await page.getByLabel("Email address", { exact: true }).fill(address);
  await page.getByRole("button", { name: "Add email address" }).click();
  let confirmation: Message | undefined;
  await expect.poll(async () => {
    confirmation = (await messages(address)).find(mail => mail.subject === "Confirm your Mettles alerts");
    return Boolean(confirmation);
  }).toBe(true);
  const href = confirmation!.text.match(/^Confirm alerts: (\S+)$/mu)?.[1];
  expect(href).toBeTruthy();
  await page.goto(href!);
  await page.getByRole("button", { name: "Confirm alerts", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Email alerts confirmed");
}

export async function addForm(page: Page, request: APIRequestContext) {
  await page.goto(alphaSite);
  await page.getByRole("link", { name: "Test a form", exact: true }).click();
  await page.getByLabel("Page address", { exact: true }).fill("https://alpha.example/forms/basic");
  await page.getByRole("button", { name: "Read page", exact: true }).click();
  await page.getByRole("button", { name: "Save this form", exact: true }).click();
  await expect(page).toHaveURL(/\/forms\/[a-f0-9-]{36}$/u);
  const url = page.url();
  const id = new URL(url).pathname.split("/").at(-1)!;
  await expect(page.getByRole("button", { name: "Send the first test" })).toHaveCount(0);
  await page.getByRole("button", { name: "Prove you control this site", exact: true }).click();
  const token = page.locator(".proof-file code").nth(1);
  await expect(token).toHaveText(/^[a-f0-9]{40}$/u);
  await setFixture(request, "/proof/dns", await token.innerText());
  await page.getByRole("button", { name: "Check now", exact: true }).click();
  await expect(page).toHaveURL(url);
  await page.getByRole("button", { name: "Send the first test", exact: true }).click();
  await expect(page).toHaveURL(url + "?message=waiting");
  await expectFormArrivals(page, 1);
  return { id, url };
}

export async function expectFormArrivals(page: Page, count: number) {
  await expect.poll(async () => {
    await page.reload();
    return page.getByRole("cell", { name: "Arrived", exact: true }).count();
  }).toBe(count);
}

export async function addJob(page: Page, request: APIRequestContext, name: string) {
  await page.goto(alphaSite);
  await page.getByRole("link", { name: "Add a job", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Save job", exact: true }).click();
  const command = page.locator(".job-command code");
  await expect(command).toHaveText(/^curl -fsS http:\/\/localhost:4418\/ping\/[A-Za-z0-9_-]{43}$/u);
  const ping = (await command.innerText()).slice("curl -fsS ".length);
  expect((await request.get(ping)).status()).toBe(200);
  await page.getByRole("link", { name: "Open this job", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/jobs\/[a-f0-9-]{36}$/u);
  return { id: new URL(page.url()).pathname.split("/").at(-1)!, ping };
}
