const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright-core",
);
const fs = require("fs");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const sender = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });
  const recipient = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await sender.newPage();
  const mobile = await recipient.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  mobile.on("pageerror", (e) => errors.push(e.message));
  const out = require("path").join(__dirname, "..", "artifacts");
  fs.mkdirSync(out, { recursive: true });
  const base = process.env.QA_WEB_URL || "http://localhost:8080";
  async function shot(p, name) {
    await p.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  }
  await page.goto(base);
  await shot(page, "01-home");
  await page.goto(base + "/login");
  await page.locator("input").nth(0).fill("demo@trustlens.demo");
  await page.locator("input[type=password]").fill("TrustLens#2026");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/history");
  await page.goto(base + "/verification/new");
  await page
    .getByLabel("Tên người nhận", { exact: true })
    .fill("Minh — dữ liệu demo");
  await page.getByLabel("Số tiền VND", { exact: true }).fill("500000");
  await page
    .getByLabel("Mục đích chuyển tiền", { exact: true })
    .fill("Mua sách theo thỏa thuận");
  await page
    .getByRole("button", { name: "Gợi ý câu hỏi", exact: true })
    .click();
  await page.getByText("Gợi ý theo mẫu nội bộ").waitFor();
  await shot(page, "02-create");
  await page
    .getByRole("button", { name: "Lưu bản nháp và xem lại", exact: true })
    .click();
  await page.waitForURL(/\/verification\/[0-9a-f-]+$/);
  const sid = page.url().split("/").pop();
  page.on("dialog", (d) => d.accept());
  await page
    .getByRole("button", { name: "Phát hành link mời", exact: true })
    .click();
  const link = page.locator("input[readonly]");
  await link.waitFor();
  const invitation = await link.inputValue();
  await page.getByAltText("QR chứa link mời xác minh").waitFor();
  await shot(page, "03-share");
  await mobile.goto(invitation);
  await mobile
    .getByRole("button", { name: "Tham gia phiên", exact: true })
    .click();
  await mobile.waitForURL(/\/verification\/[0-9a-f-]+$/);
  const inputs = mobile.locator("textarea");
  await inputs.first().waitFor();
  const n = await inputs.count();
  for (let i = 0; i < n; i++)
    await inputs
      .nth(i)
      .fill(
        i === 0
          ? "Tôi cần 2 triệu, chuyển tiền ngay để nhận sách."
          : "Mua sách theo thỏa thuận, nhưng xin thay đổi số tiền.",
      );
  const overflowBefore = await mobile.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  if (overflowBefore) throw Error("mobile horizontal overflow");
  await shot(mobile, "04-recipient");
  await mobile
    .getByRole("button", { name: "Gửi phản hồi", exact: true })
    .click();
  await mobile
    .getByRole("heading", { name: "Phản hồi đã gửi", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Phân tích phản hồi", exact: true })
    .waitFor({ timeout: 15000 });
  await page
    .getByRole("button", { name: "Phân tích phản hồi", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Mâu thuẫn cần làm rõ", exact: true })
    .waitFor();
  await shot(page, "05-analysis");
  await page.getByRole("button", { name: "Từ chối", exact: true }).click();
  await page
    .getByRole("heading", { name: "Phiên đã kết thúc", exact: true })
    .waitFor();
  await shot(page, "06-rejected");
  await page.goto(base + "/history");
  await page
    .getByText("Minh — dữ liệu demo", { exact: false })
    .first()
    .waitFor();
  await shot(page, "07-history");
  await page.goto(base + "/scanner");
  await page
    .getByRole("button", { name: "Giả mạo ngân hàng", exact: true })
    .click();
  await page.getByRole("button", { name: "Phân tích", exact: true }).click();
  await page
    .getByRole("heading", { name: "Dấu hiệu phát hiện", exact: true })
    .waitFor();
  await shot(page, "08-scanner");
  await mobile.goto(base + "/academy");
  await mobile
    .getByRole("heading", { name: "An Tâm Academy", exact: true })
    .waitFor();
  await mobile.locator("fieldset").first().waitFor();
  const sets = mobile.locator("fieldset");
  for (let i = 0; i < (await sets.count()); i++)
    await sets.nth(i).locator("input[type=radio]").first().check();
  await mobile
    .getByRole("button", { name: "Xem kết quả", exact: true })
    .click();
  await mobile.getByText(/Đúng \d\/5 tình huống/).waitFor();
  await shot(mobile, "09-academy");
  const outsider = await browser.newContext();
  const other = await outsider.newPage();
  await other.goto(`${base}/verification/${sid}`);
  await other
    .getByText("Không tìm thấy phiên hoặc bạn không có quyền truy cập.", {
      exact: true,
    })
    .waitFor();
  if (errors.length) throw Error(JSON.stringify(errors));
  fs.writeFileSync(
    `${out}/browser-qa.json`,
    JSON.stringify(
      {
        passed: true,
        flow: "two independent browser contexts, guest mobile, offline analysis and rejection",
        mobile_viewport: "390x844",
        no_horizontal_overflow: !overflowBefore,
        page_errors: errors,
        checks: [
          "login",
          "create",
          "question suggestions",
          "publish QR",
          "guest join",
          "answers",
          "analysis contradiction",
          "sender rejection",
          "history",
          "scanner",
          "academy grading",
          "outsider denied",
        ],
      },
      null,
      2,
    ),
  );
  console.log("Browser QA passed");
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
