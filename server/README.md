# 双人陪伴版 · 配对服务发布指南

配对服务负责房间、在线状态、聊天和提醒转发、共同活动及小游戏。只使用单人桌宠或离线小剧场时，无需部署。

## 1. 准备发布产物

生产环境推荐 Node.js 22。将这些文件放进同一个版本目录，例如 `/opt/yierbubu/releases/0.3.1`：

- 完整的 `server/` 目录，不要只复制入口文件。
- 根目录的 `pair-interactions.json`、`together.json`、`package.json`、`package-lock.json`。
- 可选：同一版本源码执行 `npm ci && npm run build` 生成的 `dist/`。只提供 WebSocket 时可省略；托管网页时发布整个目录，包括 `dist/assets/`。

在版本目录安装生产依赖：

```bash
npm ci --omit=dev
```

## 2. 配置 systemd 服务

[systemd 示例](yierbubu-pair.service)使用专用系统用户 `yierbubu`、固定运行目录 `/opt/yierbubu/current` 和环境文件 `/etc/yierbubu-pair.env`。准备该系统用户和组，确认它能读取部署目录，且服务的 PATH 能找到 Node.js。把 `current` 指到上一步的版本目录，再将示例服务文件安装到 `/etc/systemd/system/yierbubu-pair.service`。

公网部署时，示例环境文件可这样写（将域名和允许来源替换为实际值）：

```dotenv
PAIR_HOST=127.0.0.1
PAIR_PORT=1431
PAIR_DATA_FILE=/var/lib/yierbubu-pair/pairs.json
PAIR_STATIC_ROOT=/opt/yierbubu/current/dist
PAIR_ORIGINS=https://pet.example.com,http://tauri.localhost,https://tauri.localhost,tauri://localhost
```

| 字段 | 默认值 | 发布时注意 |
| --- | --- | --- |
| `PAIR_HOST` | `127.0.0.1` | 公网建议保持回环监听，通过反向代理访问。 |
| `PAIR_PORT` | `1431` | HTTP 和 WebSocket 共用端口。 |
| `PAIR_ORIGINS` | 空 | 允许的 WebSocket Origin，用英文逗号分隔，不加空格。空值表示不检查 Origin。按实际网页与桌面来源调整。 |
| `PAIR_DATA_FILE` | `pair-data/pairs.json` | 保存已确认的配对和恢复凭据。生产放在发布目录和静态目录之外；由服务用户读写，限制文件访问权限并备份。 |
| `PAIR_STATIC_ROOT` | 未启用 | 可选，只指向构建好的 `dist/`，不要指向仓库根目录。 |
| `PAIR_UPDATE_ROOT` | 未启用 | 可选，同服务托管已签名安装更新文件时才配置。自动更新清单需另外发布，不会随服务重启自动生成。 |

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now yierbubu-pair
curl -fsS http://127.0.0.1:1431/health
```

首次启动后期望健康接口返回 `{"ok":true}`。排查启动问题可用 `journalctl -u yierbubu-pair -n 50`。

## 3. 对外提供 HTTPS 和 WSS

在已有 TLS 反代中，将普通 HTTP 请求转到服务端；`/pair` 还需要转发 WebSocket 的 `Upgrade` 和 `Connection` 请求头。以下配置片段放进一个已配置证书的 Nginx `server` 块：

```nginx
location / {
    proxy_pass http://127.0.0.1:1431;
    proxy_set_header Host $host;
}
location = /pair {
    proxy_pass http://127.0.0.1:1431;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

客户端填 `wss://你的域名/pair`。如部署了网页，用户可以打开同域名的 `/duo.html`。WSS 保护传输过程，但服务端仍可读取中转消息；默认不会把聊天、进行中的活动或未确认的邀请写入配对数据文件。

## 4. 升级和回滚

1. 在新版本目录准备服务模块、两份 JSON、依赖及同版本网页，不直接覆盖正在运行的目录。
2. 记录旧 `current` 指向，备份持久化配对文件，但不修改生产文件路径和权限。切换 `current` 后执行 `sudo systemctl restart yierbubu-pair`。
3. 检查 `/health`。如发布了网页，再从公网确认 `/duo.html` 可打开、`/pair` 能连接；新版小剧场与共同活动还需要双方客户端支持。
4. 新版本不健康时，将 `current` 指回旧目录并重启。**不要用备份覆盖仍有效的生产配对文件**，以免丢失升级后新建立的配对。若格式发生不兼容变更，按该版迁移说明处理。

重启会中断进行中的活动或球局，已确认并持久化的配对可以恢复。客户端自动更新和服务端发布分开操作，见[打包与发布指南](../docs/release-guide.md)。

## 本地开发

需要本地验证时，在仓库根目录执行 `npm ci` 和 `npm run pair:server`，连接 `ws://127.0.0.1:1431/pair`。两台电脑应使用双方均可到达的同一地址。服务端回归检查：`npm run test:pair`（需完整开发依赖）。
