# IGP Community Hub

InGenius Prep 官方讲座报名 + 学生项目招募（相亲角）网站，带团队后台。

## 结构

| 位置 | 作用 |
|---|---|
| `public/index.html` | 网站页面（公开页面 + `#admin` 团队后台） |
| `netlify/functions/content.mjs` | `GET /api/content`：公开的活动和项目 |
| `netlify/functions/apply.mjs` | `POST /api/apply`：学生/家长提交申请 |
| `netlify/functions/admin.mjs` | `/api/admin/*`：登录、申请收件箱、编辑活动和项目 |
| `netlify/lib/hub.mjs` | 共用代码：存储、登录校验、数据校验 |
| `netlify/lib/seed.mjs` | 初始内容，只在第一次运行、存储为空时写入 |

数据存在 Netlify Blobs（Netlify 自带，无需额外设置）。

## 必须设置的环境变量

`ADMIN_PASSWORD`：团队后台的共用密码。在 Netlify 的 Site configuration → Environment variables 里添加，添加或修改后需要重新部署一次才生效。修改密码会让所有人退出登录。

## 团队后台

网址后面加 `#admin`，例如 `https://ingeniusprep-community-hub.netlify.app/#admin`。输入名字和管理员密码登录，登录状态保留 12 小时。

## 内容更新

登录后台后在"活动""项目"标签页直接新增、编辑、删除，保存后网站立即更新。注意：`netlify/lib/seed.mjs` 只是初始内容，修改它不会覆盖已经存在的数据。
