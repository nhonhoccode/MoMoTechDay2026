const { chromium } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright-core",
);
const fs = require("fs");
const path = require("path");
let runningBrowser;
(async () => {
  const base = process.env.QA_WEB_URL || "http://localhost:8080";
  const out = path.join(__dirname, "..", "artifacts", "simple-verification");
  fs.mkdirSync(out, { recursive: true });
  const browser = (runningBrowser = await chromium.launch({
    executablePath: process.env.CHROME_EXECUTABLE || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  }));
  const sender = await browser.newContext({
    viewport: { width: 1360, height: 980 },
    ignoreHTTPSErrors: true,
  });
  const recipient = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    ignoreHTTPSErrors: true,
  });
  await recipient.addInitScript(() => {
    const Native = window.WebSocket;
    window.__qaSockets = [];
    window.WebSocket = new Proxy(Native, {
      construct(Target, args) {
        const socket = new Target(...args);
        window.__qaSockets.push(socket);
        const send = socket.send.bind(socket);
        socket.send = function (data) {
          send(data);
          if (window.__qaDropNext && JSON.parse(data).type === "message") {
            window.__qaDropNext = false;
            setTimeout(() => socket.close(), 1);
          }
        };
        return socket;
      },
    });
  });
  const page = await sender.newPage();
  const mobile = await recipient.newPage();
  const errors = [];
  const sockets = [];
  let roomGets = 0,
    analyses = 0;
  for (const p of [page, mobile]) {
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("websocket", (ws) => {
      if (/\/sessions\/[^/]+\/ws$/.test(new URL(ws.url()).pathname))
        sockets.push(ws.url());
    });
    p.on("request", (r) => {
      if (
        r.method() === "GET" &&
        /\/api\/v1\/sessions\/[0-9a-f-]+$/.test(new URL(r.url()).pathname)
      )
        roomGets++;
      if (/\/sessions\/[^/]+\/analyze$/.test(new URL(r.url()).pathname))
        analyses++;
    });
  }
  async function shot(p, name) {
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.screenshot({ path: path.join(out, name + ".png"), fullPage: true });
  }
  function card(p, q) {
    return p.getByRole("article", { name: "Câu hỏi: " + q, exact: true });
  }
  async function create(name) {
    await page.goto(base + "/verification/new");
    await page.getByLabel("Tên người nhận", { exact: true }).fill(name);
    await page
      .getByLabel("Số tiền dự định chuyển (VND)", { exact: true })
      .fill("500000");
    await page
      .getByLabel("Mục đích chuyển tiền", { exact: true })
      .fill("Mua sách đã thỏa thuận — dữ liệu giả lập");
    await page
      .getByRole("button", { name: "Tạo phiên & lấy link mời", exact: true })
      .click();
    await page.waitForURL(/\/verification\/[0-9a-f-]+$/);
    await page.getByText("Đã kết nối", { exact: true }).waitFor();
    await page.getByLabel("Link mời người nhận", { exact: true }).waitFor();
    return page.url().split("/").pop();
  }
  async function openChoice(value) {
    await page
      .getByRole("button", {
        name:
          value === "yes" ? "Tôi sẽ chuyển khoản" : "Tôi không chuyển khoản",
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    if (await dialog.getByRole("checkbox").count())
      throw Error("extra confirmation checklist");
    return dialog;
  }
  async function finishChoice(value) {
    await page
      .getByRole("dialog")
      .getByRole("button", {
        name:
          value === "yes"
            ? "Ghi nhận: tôi sẽ chuyển khoản"
            : "Ghi nhận: tôi không chuyển khoản",
        exact: true,
      })
      .click();
    await page
      .getByRole("heading", {
        name:
          value === "yes"
            ? "Người gửi đã chọn chuyển khoản"
            : "Người gửi đã chọn không chuyển khoản",
        exact: true,
      })
      .waitFor();
  }
  async function joinCurrent() {
    const invitation = await page
      .getByLabel("Link mời người nhận", { exact: true })
      .inputValue();
    const url = new URL(invitation),
      origin = new URL(base);
    url.protocol = origin.protocol;
    url.host = origin.host;
    await mobile.goto(url.href);
    await mobile
      .getByRole("button", { name: "Vào phiên xác minh", exact: true })
      .click();
    await mobile.waitForURL(/\/verification\/[0-9a-f-]+$/);
    await mobile.getByText("Đã kết nối", { exact: true }).waitFor();
  }
  // Keep QA sessions out of the shared demo user's history.
  const email = "qa-flow-" + Date.now() + "@example.com";
  const password = "Example#2026";
  const registered = await page.request.post(base + "/api/v1/auth/register", {
    data: { email, password, display_name: "Kiểm thử phiên demo" },
  });
  if (registered.status() !== 201)
    throw Error("QA account registration failed: " + (await registered.text()));
  await page.goto(base + "/login");
  await page.locator("input").nth(0).fill(email);
  await page.locator("input[type=password]").fill(password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/history");
  const sid = await create("Minh — phiên hỏi đáp demo");
  await shot(page, "01-invitation");
  await joinCurrent();
  const sq = "Bạn có thể xác nhận mục đích nhận khoản tiền này không?";
  const answerOne = "Mua sách đã thống nhất, 500.000 đồng và nhận trực tiếp.";
  const answerTwo =
    "Mua sách đã thống nhất, 500.000 đồng, nhận trực tiếp chiều nay.";
  await card(mobile, sq)
    .getByRole("textbox", { name: "Câu trả lời của bạn", exact: true })
    .fill(answerOne);
  await mobile.getByRole("button", { name: /^Trao đổi thêm/ }).click();
  await mobile.getByRole("button", { name: /^Câu hỏi & phản hồi/ }).click();
  if (
    (await card(mobile, sq)
      .getByRole("textbox", { name: "Câu trả lời của bạn", exact: true })
      .inputValue()) !== answerOne
  )
    throw Error("draft lost on tab change");
  await shot(mobile, "02-answer");
  await card(mobile, sq)
    .getByRole("button", { name: "Gửi phản hồi", exact: true })
    .click();
  await card(page, sq).getByText(answerOne, { exact: true }).waitFor();
  await mobile
    .getByRole("heading", { name: "Đã gửi phản hồi", exact: true })
    .waitFor();
  await page
    .getByRole("heading", { name: "Đã nhận được phản hồi", exact: true })
    .waitFor();
  for (const p of [page, mobile]) {
    if (
      await p
        .getByRole("button", {
          name: /Khớp thông tin|Thông tin đúng với tôi|Cần làm rõ/,
        })
        .count()
    )
      throw Error("old verification steps still required");
    if (await p.getByRole("tablist").count())
      throw Error("unnecessary question tabs");
  }
  if (
    await mobile
      .getByRole("button", { name: "Tôi sẽ chuyển khoản", exact: true })
      .count()
  )
    throw Error("recipient can decide");
  await shot(page, "03-response-received");
  await shot(mobile, "04-mobile-replied");
  await page.getByRole("button", { name: /^Trao đổi thêm/ }).click();
  await mobile.getByRole("button", { name: /^Trao đổi thêm/ }).click();
  await mobile.evaluate(() => (window.__qaDropNext = true));
  const text = "Tin nhắn thử nối lại, chỉ lưu một lần.";
  await mobile
    .getByRole("textbox", { name: "Tin nhắn", exact: true })
    .fill(text);
  await mobile.getByRole("button", { name: "Gửi", exact: true }).click();
  await page.getByRole("log").getByText(text, { exact: true }).waitFor();
  await mobile.reload();
  await mobile.getByText("Đã kết nối", { exact: true }).waitFor();
  await mobile.getByRole("button", { name: /^Trao đổi thêm/ }).click();
  await mobile.getByRole("log").getByText(text, { exact: true }).waitFor();
  if (
    (await mobile.getByRole("log").getByText(text, { exact: true }).count()) !==
    1
  )
    throw Error("duplicate after reconnect");
  await page.getByRole("button", { name: /^Câu hỏi & phản hồi/ }).click();
  await mobile.getByRole("button", { name: /^Câu hỏi & phản hồi/ }).click();
  let dialog = await openChoice("yes");
  await shot(page, "05-sender-decision");
  // A new reply must not be hidden behind an already-open decision.
  await card(mobile, sq)
    .getByRole("button", { name: "Bổ sung phản hồi", exact: true })
    .click();
  await card(mobile, sq)
    .getByRole("textbox", { name: "Câu trả lời của bạn", exact: true })
    .fill(answerTwo);
  await card(mobile, sq)
    .getByRole("button", { name: "Gửi phản hồi", exact: true })
    .click();
  await dialog
    .getByText("Phiên vừa có phản hồi mới. Đóng hộp này để đọc rồi chọn lại.", {
      exact: true,
    })
    .waitFor();
  if (
    !(await dialog
      .getByRole("button", {
        name: "Ghi nhận: tôi sẽ chuyển khoản",
        exact: true,
      })
      .isDisabled())
  )
    throw Error("stale decision enabled");
  await dialog.getByRole("button", { name: "Quay lại", exact: true }).click();
  await card(page, sq).getByText(answerTwo, { exact: true }).waitFor();
  await openChoice("yes");
  await finishChoice("yes");
  await mobile
    .getByRole("heading", {
      name: "Người gửi đã chọn chuyển khoản",
      exact: true,
    })
    .waitFor();
  await shot(page, "06-decision-recorded");
  await mobile.reload();
  await mobile
    .getByRole("heading", {
      name: "Người gửi đã chọn chuyển khoản",
      exact: true,
    })
    .waitFor();
  await card(mobile, sq).getByText(answerTwo, { exact: true }).waitFor();
  if (
    await mobile
      .getByRole("button", { name: "Gửi phản hồi", exact: true })
      .count()
  )
    throw Error("closed session writable");
  const overflow = await mobile.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  if (overflow) throw Error("mobile horizontal overflow");
  // The exact same one-reply flow also permits a negative decision.
  await create("Demo đọc phản hồi và không chuyển");
  await joinCurrent();
  await card(mobile, sq)
    .getByRole("textbox", { name: "Câu trả lời của bạn", exact: true })
    .fill("Tôi chưa nhận được thỏa thuận về khoản tiền này.");
  await card(mobile, sq)
    .getByRole("button", { name: "Gửi phản hồi", exact: true })
    .click();
  await card(page, sq)
    .getByText("Tôi chưa nhận được thỏa thuận về khoản tiền này.", {
      exact: true,
    })
    .waitFor();
  await openChoice("no");
  await finishChoice("no");
  await mobile
    .getByRole("heading", {
      name: "Người gửi đã chọn không chuyển khoản",
      exact: true,
    })
    .waitFor();
  // Asking back stays optional, with replies in the same list.
  await create("Demo hỏi lại tùy chọn");
  await joinCurrent();
  await mobile
    .getByRole("button", { name: "Hỏi lại người gửi (tùy chọn)", exact: true })
    .click();
  const rq = "Bạn chuyển khoản theo thỏa thuận nào giữa chúng ta?";
  await mobile
    .getByRole("textbox", { name: "Đặt câu hỏi cho người gửi", exact: true })
    .fill(rq);
  await mobile
    .getByRole("button", { name: "Gửi câu hỏi", exact: true })
    .click();
  await card(page, rq)
    .getByRole("textbox", { name: "Câu trả lời của bạn", exact: true })
    .fill("Thanh toán sách đã xem, nhận trực tiếp chiều nay.");
  await card(page, rq)
    .getByRole("button", { name: "Gửi phản hồi", exact: true })
    .click();
  await card(mobile, rq)
    .getByText("Thanh toán sách đã xem, nhận trực tiếp chiều nay.", {
      exact: true,
    })
    .waitFor();
  await openChoice("no");
  await finishChoice("no");
  await create("Demo quyền quyết định của người gửi");
  await openChoice("yes");
  await finishChoice("yes");
  const outsider = await browser.newContext({ ignoreHTTPSErrors: true });
  const other = await outsider.newPage();
  await other.goto(base + `/verification/${sid}`);
  await other
    .getByText("Cần đăng nhập hoặc quyền tham gia phòng.", { exact: true })
    .waitFor();
  if (errors.length) throw Error(JSON.stringify(errors));
  if (analyses !== 0) throw Error("decision unexpectedly requires AI");
  if (roomGets !== 0) throw Error("room is polling REST");
  const expected = base.startsWith("https:") ? "wss:" : "ws:";
  if (
    !sockets.length ||
    sockets.some((u) => !u.startsWith(expected) || new URL(u).search)
  )
    throw Error("invalid socket transport");
  fs.writeFileSync(
    path.join(out, "browser-qa.json"),
    JSON.stringify(
      {
        passed: true,
        transport: expected,
        websocket_connections: sockets.length,
        room_rest_gets: roomGets,
        ai_calls: analyses,
        mobile: "390x844",
        page_errors: errors,
        checks: [
          "one-submit creation and invitation",
          "single question-and-reply list",
          "answer draft survives tab change",
          "recipient sends reply live",
          "no review or bilateral confirmation steps",
          "optional question back and sender reply",
          "revised reply invalidates open decision",
          "reconnect without duplicate",
          "persisted reply on reload",
          "sender chooses transfer after one reply without AI",
          "sender chooses no after a reply",
          "recipient sees final decision read-only",
          "sender retains final choice with pending questions",
          "outsider denied",
          "mobile no overflow",
        ],
      },
      null,
      2,
    ),
  );
  console.log("Simple reply flow QA passed: " + expected);
  await browser.close();
})().catch(async (e) => {
  console.error(e);
  if (runningBrowser) await runningBrowser.close();
  process.exitCode = 1;
});
