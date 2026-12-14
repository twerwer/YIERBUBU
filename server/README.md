# 双人陪伴版 · 配对服务

配对服务负责房间、在线状态、消息转发、活动计时和小游戏。只使用单人桌宠或离线小剧场时，无需启动服务。

## 在本机试用

在仓库根目录使用 Node.js 22 执行以下命令。

```sh
npm ci
npm run pair:server
```

打开 [健康检查](http://127.0.0.1:1431/health) 确认服务已启动。两个客户端在「双人房间 → 连接设置」里填写 `ws://127.0.0.1:1431/pair`。若在两台电脑上使用，回环地址只指向各自的电脑，需改成双方都能访问的同一个服务。

## 部署自己的服务

保留完整的 `server/` 目录、根目录的 `pair-interactions.json`、`together.json`、`package.json` 和 `package-lock.json`。在根目录执行 `npm ci --omit=dev`，设置环境变量后运行 `node server/pair-server.mjs`。可参考 [deployment.env.example](deployment.env.example)，程序从进程环境读取配置。

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PAIR_HOST` | `127.0.0.1` | 监听地址 |
| `PAIR_PORT` | `1431` | HTTP 和 WebSocket 共用的端口 |
| `PAIR_ORIGINS` | 空 | 允许的 Origin，以逗号分隔。留空时不检查来源 |
| `PAIR_DATA_FILE` | `pair-data/pairs.json` | 已确认的配对信息和恢复凭据，放在公开目录之外 |
| `PAIR_STATIC_ROOT` | 未启用 | 可选，指向构建产物 `dist/`，不要指向仓库根目录 |
| `PAIR_UPDATE_ROOT` | 未启用 | 可选，用于单独托管更新文件 |

公网使用时建议让服务只监听回环地址，在反向代理上启用 TLS，转发 `/pair` 的 WebSocket 升级请求。将客户端设为 `wss://你的域名/pair`。按实际桌面和网页来源限制 Origin。保护并备份配对文件，不要上传到公开仓库。服务端可以读取中转消息，默认不将聊天、活动和未确认的邀请写入配对文件。

## 版本与验证

客户端和服务端通过 `sceneVersion` 与 `togetherVersion` 确认支持的互动。升级时请同步更新模块和两个 JSON 文件。重启会中断进行中的活动，已保存的配对可以恢复。运行 `npm run test:pair` 验证配对、活动和小游戏。
