import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const $ = (id) => document.getElementById(id);
const configured = SUPABASE_URL.startsWith("https://") && !SUPABASE_ANON_KEY.includes("YOUR_");
const form = $("registration-form");
const submitButton = $("submit-button");
let supabase;
let activeActivity = null;
let submissions = [];

function message(text, error = false) {
  $("form-message").textContent = text;
  $("form-message").classList.toggle("error", error);
}
function setStatus(text, kind = "") {
  $("live-status").textContent = text;
  $("live-status").className = `status-pill ${kind}`;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function formatDate(value) {
  if (!value) return "未设置";
  const d = new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat("zh-CN", {year:"numeric",month:"long",day:"numeric"}).format(d);
}
function formatTime(value) { return value ? value.slice(0,5) : ""; }

async function refresh() {
  if (!supabase) return;
  const [{data: activities, error: activityError}, {data: count, error: countError}] = await Promise.all([
    supabase.from("activities").select("id,title,event_date,start_time,end_time,location,expected_count").eq("is_active", true).limit(1),
    supabase.rpc("active_submission_count")
  ]);
  if (activityError || countError) {
    setStatus("连接异常", "error");
    return;
  }
  activeActivity = activities?.[0] ?? null;
  const total = Number(count ?? 0);
  $("submitted-count").textContent = total;
  const expected = activeActivity?.expected_count;
  $("expected-count").textContent = expected ? `/ ${expected} 人` : "人";
  const ratio = expected ? Math.min(100, total / expected * 100) : 0;
  $("progress-fill").style.width = `${ratio}%`;
  $("progress-caption").textContent = expected ? `提交进度 ${Math.round(ratio)}%` : "已成功登记人数";
  $("remaining-count").textContent = expected ? `还差 ${Math.max(0, expected-total)} 人` : "";
  $("event-details").innerHTML = activeActivity ? `
    <div class="event-item"><small>活动名称</small><strong>${escapeHtml(activeActivity.title)}</strong></div>
    <div class="event-item"><small>活动日期</small><strong>${formatDate(activeActivity.event_date)}</strong></div>
    <div class="event-item"><small>活动时间</small><strong>${[formatTime(activeActivity.start_time),formatTime(activeActivity.end_time)].filter(Boolean).join(" — ") || "待安排"}</strong></div>
    <div class="event-item"><small>活动地点</small><strong>${escapeHtml(activeActivity.location || "待安排")}</strong></div>` :
    `<p class="empty-state">目前没有开放登记的活动，请等待负责人发布活动。</p>`;
  submitButton.disabled = !activeActivity;
  setStatus("数据已同步", "online");
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activeActivity || !supabase) return;
  const name = $("member-name").value.trim();
  const className = $("member-class").value.trim();
  if (name.length < 2 || className.length < 2) return message("请填写有效的姓名和班级。", true);
  submitButton.disabled = true;
  submitButton.textContent = "正在提交…";
  message("");
  const {error} = await supabase.from("submissions").insert({
    activity_id: activeActivity.id, name, class_name: className
  });
  if (error) {
    message(error.code === "23505" ? "该姓名与班级已登记过，无需重复提交。" : "提交失败，请稍后重试或联系负责人。", true);
  } else {
    form.reset();
    message("提交成功，登记人数已更新。");
    await refresh();
    if (!$("admin-view").hidden) await loadAdminRows();
  }
  submitButton.disabled = !activeActivity;
  submitButton.textContent = "提交登记";
});

async function loadAdminRows() {
  if (!activeActivity) {
    $("submission-rows").innerHTML = `<tr><td colspan="3">当前没有开放中的活动</td></tr>`;
    return;
  }
  const {data, error} = await supabase.from("submissions")
    .select("name,class_name,created_at")
    .eq("activity_id", activeActivity.id)
    .order("created_at", {ascending:true});
  if (error) return;
  submissions = data ?? [];
  $("admin-summary").textContent = `${activeActivity.title} · 共 ${submissions.length} 人完成登记`;
  $("submission-rows").innerHTML = submissions.length ? submissions.map((row) => `
    <tr><td>${escapeHtml(row.name)}</td><td>${escapeHtml(row.class_name)}</td><td>${new Date(row.created_at).toLocaleString("zh-CN",{hour12:false})}</td></tr>`).join("") :
    `<tr><td colspan="3">暂无提交记录</td></tr>`;
}
$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const {error} = await supabase.auth.signInWithPassword({email:$("admin-email").value.trim(),password:$("admin-password").value});
  if (error) return message("登录失败，请检查账号、密码及管理员权限。", true);
  $("login-form").hidden = true;
  $("admin-view").hidden = false;
  await refresh();
  await loadAdminRows();
});
$("logout-button").addEventListener("click", async () => {
  await supabase.auth.signOut();
  $("admin-view").hidden = true;
  $("login-form").hidden = false;
});
$("export-button").addEventListener("click", () => {
  if (!submissions.length) return;
  const rows = [["姓名","班级","提交时间"], ...submissions.map(x => [x.name,x.class_name,new Date(x.created_at).toLocaleString("zh-CN",{hour12:false})])];
  const csv = "\uFEFF" + rows.map(row => row.map(v => `"${String(v).replace(/"/g,'""')}"`).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
  const a = document.createElement("a"); a.href = url; a.download = "摄影社团公假登记名单.csv"; a.click(); URL.revokeObjectURL(url);
});
$("event-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = {
    p_title: $("new-title").value.trim(),
    p_event_date: $("new-date").value,
    p_start_time: $("new-start").value || null,
    p_end_time: $("new-end").value || null,
    p_location: $("new-location").value.trim() || null,
    p_expected_count: $("new-expected").value ? Number($("new-expected").value) : null
  };
  const button = $("event-form").querySelector("button");
  button.disabled = true; button.textContent = "正在发布…";
  const {error} = await supabase.rpc("start_activity", payload);
  button.disabled = false; button.textContent = "发布并启用本次活动";
  if (error) return message("发布失败：请确认当前账号具有管理员权限，并检查数据库设置。", true);
  $("event-form").reset();
  message("新活动已发布，旧活动已停止接收登记。");
  await refresh(); await loadAdminRows();
});

if (!configured) {
  setStatus("等待配置", "error");
  $("event-details").innerHTML = `<p class="empty-state">网站前端已就绪。完成 Supabase 配置后即可开放登记。</p>`;
  message("尚未配置数据库。请先按照 README 完成 Supabase 初始化。", true);
  $("login-form").hidden = true;
} else {
  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  await refresh();
  const {data:{session}} = await supabase.auth.getSession();
  if (session) {
    $("login-form").hidden = true;
    $("admin-view").hidden = false;
    await loadAdminRows();
  }
  // ponytail: 5 秒轮询换取最少的实时基础设施；规模很小时足够，若需秒级推送再接 Realtime。
  window.setInterval(refresh, 5000);
}
