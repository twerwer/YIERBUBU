<div align="center">
  <img src="src-tauri/icons/icon.png" alt="YIERBUBU 图标" width="80" />
  <h1>YIERBUBU · 双人陪伴版</h1>
  <p><strong>两台电脑，各忙各的，也能一起待一会儿。</strong></p>
  <p><a href="https://github.com/twerwer/YIERBUBU/releases/tag/v0.3.1"><strong>下载 Windows 0.3.1</strong></a> · <a href="http://101.201.237.12:9000/duo.html">打开网页双人房间</a> · <a href="server/README.md">部署配对服务</a></p>
  <sub>由 twerwer 维护的非官方社区分支，基于 <a href="https://github.com/RedIce007/YIERBUBU">RedIce007/YIERBUBU</a> 开发。代码采用 MIT 许可证。</sub>
</div>

## 两个人可以做什么

一二和布布是会跟着键鼠动作的桌宠。可以一个人用，也可以和搭子跨设备配对：工作时各有一只陪着，休息时一起聊天、猜拳或打球。

| 场景 | 功能 |
| --- | --- |
| 各自工作 | 桌宠跟随敲键、移动鼠标和待机动作。支持悬浮置顶、自定义大小、透明度、键盘布局和外观。配对后可以看到伙伴是工作、离开、休息还是吃饭。 |
| 打个招呼 | 直接发消息，桌宠头顶弹出气泡。也能摸头、戳脸、比心，或点一下提醒对方喝水、吃饭、下班。自己的定时提醒独立设置。 |
| 一起休息 | 猜拳先选手势、点 ✓ 确认，双方出完后桌宠才一起亮牌。双人台球由配对服务同步球路与比分，双方轮流拉杆击球。 |
| 一起专注或收工 | 发起 5、25 或 45 分钟的共同专注，也可以邀请伙伴一起下班或互道晚安。 |
| 双人小剧场 | 飞吻、投喂奶茶、隔空击掌等 8 段互动；其中部分动作可在双方空闲时自动触发，也可以关掉自动播放。 |
| 看看今天谁更忙 | 双方自愿开启后，可对比当天的按键次数和鼠标移动总量。默认不共享，不记录输入文字、具体按键或鼠标轨迹。 |

<p align="center">
  <img src="docs/demos/partner-tools.png" width="255" alt="伙伴桌宠和互动工具栏" />
  <img src="docs/demos/partner-reminders.png" width="255" alt="喝水、吃饭和下班提醒菜单" />
</p>

<p align="center">
  <img src="docs/demos/together-night.png" width="660" alt="互道晚安后戴上睡帽的一二和布布" />
</p>

## 下载与使用

| 版本 | 入口 |
| --- | --- |
| 网页版 | [在线双人房间](http://101.201.237.12:9000/duo.html)，无需安装，可体验配对、聊天、提醒、猜拳和台球。 |
| Windows x64 | [0.3.1 安装包](http://101.201.237.12:9000/updates/YIERBUBU_0.3.1_x64-setup.exe) · [GitHub Release 与校验文件](https://github.com/twerwer/YIERBUBU/releases/tag/v0.3.1)。 |
| macOS | [0.2.9 通用 DMG](http://101.201.237.12:9000/updates/YIERBUBU_0.2.9_universal.dmg) · [0.2.9 免安装包](http://101.201.237.12:9000/updates/YIERBUBU_0.2.9_universal.app.tar.gz)。支持 Intel 和 Apple 芯片，未做 Apple 公证。0.3.1 尚无预编译 Mac 包，可[从源码构建](docs/release-guide.md)。 |
| 离线小剧场 | [下载演示 HTML](https://github.com/twerwer/YIERBUBU/releases/download/v0.3.1/YIERBUBU-scenes.html)，浏览器打开即可，不用配对。 |

联机时，两台设备连接同一个服务。一方创建房间，把 9 位邀请码私发给伙伴，房主确认后建立配对；以后上线可恢复，不用反复输入邀请码。桌面端在「双人房间 → 连接设置」填写服务地址。双人小剧场、共同活动等新功能需要客户端与服务端都支持。

> 公共试用服使用明文 HTTP 和 WebSocket，请用临时昵称，不要发送敏感内容。聊天记录保存在客户端，服务端负责中转，默认只持久化已确认的配对信息。装过原版时建议先备份配置，因为本分支可能覆盖原应用或共用设置。

## 部署和发布服务端

配对服务是一个 Node.js 进程，提供 WebSocket 房间、状态同步、聊天提醒和游戏。可以只部署配对服务，也可以同时托管同版本的网页。单机桌宠和离线小剧场不需要服务端。

1. **准备产物。** 从同一版本取完整的 `server/`、`pair-interactions.json`、`together.json`、`package.json` 和 `package-lock.json`。如要提供网页，用 Node.js 22 在源码目录执行 `npm ci && npm run build`，并发布生成的 `dist/`。生产目录执行 `npm ci --omit=dev`，不需要 Rust 或桌面打包工具。
2. **配置服务。** 用 [systemd 示例](server/yierbubu-pair.service) 运行 Node.js。将 `PAIR_DATA_FILE` 指向发布目录之外的持久化文件；托管网页才设置 `PAIR_STATIC_ROOT`，指向 `dist/`，不能指向仓库根目录。
3. **对外开放。** 生产环境推荐由 Nginx 等反代处理 HTTPS，转发 `/pair` 的 WebSocket 升级请求，并限制允许的 Origin。客户端填写 `wss://你的域名/pair`。
4. **升级与回滚。** 把新版本放到独立目录，与网页一并切换；保留旧版本和现有配对文件。重启后检查 `/health`，失败就切回上一个发布目录。重启会结束进行中的活动，但已确认的配对可恢复。

[查看配置字段、systemd 命令与发布检查](server/README.md)。服务端升级、安装包发布、客户端自动更新是三件不同的事：更新服务器不会自动升级桌面端。客户端安装包与更新签名见[打包与发布指南](docs/release-guide.md)。

## 开发与贡献

- 桌面端：Tauri 2、Rust、TypeScript、Canvas 2D。配对服务：Node.js、WebSocket。
- 本地开发运行 `npm ci` 后执行 `npm run dev`；回归检查用 `npm test`，只检查联机服务用 `npm run test:pair`。
- [发布说明](docs/release-notes.md) · [反馈与建议](https://github.com/twerwer/YIERBUBU/issues)

## 致谢与许可证

感谢 [RedIce007/YIERBUBU](https://github.com/RedIce007/YIERBUBU) 提供原始桌宠、角色动画和跨平台框架。本分支代码沿用 [MIT 许可证](LICENSE)，保留原作者版权声明。角色形象及第三方素材的权利归各自权利人所有。
