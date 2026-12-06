# 摄影社团 · 公假登记

轻量级网页：成员自由填写姓名和班级；同一场活动中相同姓名+班级只能登记一次；顶部人数每 5 秒自动刷新。负责人登录后可发布活动、查看名单并导出 CSV。

## 文件

- `index.html`：页面结构
- `style.css`：简约响应式样式
- `app.js`：登记、统计、管理逻辑
- `config.js`：Supabase 项目配置
- `supabase.sql`：数据库表、唯一约束、RLS 与 RPC

## 部署步骤

1. 在 Supabase 创建一个项目。
2. 打开 SQL Editor，运行本目录的 `supabase.sql`。
3. 在 Supabase Project Settings → API 中复制 Project URL 和 anon/public key，填入 `config.js`。
   - 只能填写 anon/public key。
   - **不要**把 `service_role` key 放入前端、GitHub 仓库或任何公开文件。
4. 在 Supabase Authentication → Users 中创建负责人账号。
5. 在该用户的 `app_metadata` 中设置 `{"role":"admin"}`。必须是 `app_metadata`，不要使用用户可自行修改的 `user_metadata`。
6. 将整个目录内容推送到 GitHub 仓库根目录（或 Pages 指定目录），在仓库 Settings → Pages 启用 GitHub Pages。
7. 打开网站，用负责人账号进入“负责人入口”，发布第一场活动。

## 运行与测试

可用任意静态 HTTP 服务预览，例如在本目录执行：

```bash
python -m http.server 8000
```

然后访问 `http://localhost:8000`。不要直接双击 `index.html`，ES module 通常需要 HTTP 服务。

## 数据与安全边界

- 匿名访客只能读取当前活动与汇总人数，不能读取成员提交明细。
- 成员提交仅允许写入当前开放活动；数据库唯一索引阻止同一活动内重复姓名+班级。
- 负责人名单查询受 RLS 保护，必须使用具有 `app_metadata.role=admin` 的 Supabase 登录账号。
- 姓名+班级只能防止无意重复，**不能证明真实身份**：成员仍可能冒用他人姓名和班级。若后续需要身份可信度，增加专属登记码或学校账号验证。
- 公共匿名写入存在恶意刷提交的可能。当前版本适用于小规模、可信校园内部使用；若公开链接传播范围较大，应增加验证码/邀请口令和提交频率限制。
- 顶部统计采用 5 秒轮询，降低实时订阅配置复杂度；不是毫秒级推送。
- 公假是否批准仍由负责人核实，网站记录不等于学校正式公假审批。

## 已知限制

当前不包含成员名册、自动识别学号、审批流或短信通知；这些均未被当前需求要求。
