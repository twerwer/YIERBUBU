<div align="center">
  <img src="src-tauri/icons/icon.png" alt="" width="80" />
  <h1>YIERBUBU · 双人陪伴版</h1>
  <p>两台电脑，一间小屋。你敲键盘时，另一边的布布也会跟着忙起来。</p>
  <p><a href="https://github.com/twerwer/YIERBUBU/releases/latest"><strong>下载安装包</strong></a> · <a href="https://github.com/twerwer/YIERBUBU/releases/latest/download/YIERBUBU-scenes.html">下载离线小剧场</a> · <a href="server/README.md">自建配对服务</a></p>
</div>

这是由 [twerwer](https://github.com/twerwer/YIERBUBU) 维护的**非官方社区分支**，基于 [RedIce007/YIERBUBU](https://github.com/RedIce007/YIERBUBU) 开发。原作让一二和布布在同一台电脑上轮流陪你打字。这个版本保留了单人桌宠，增加了跨设备配对，两个人可以各自带着一只桌宠，互相打招呼、约一段专注时间，或在睡前道声晚安。

![双人小剧场中的互道晚安，一二和布布戴着睡帽入睡](docs/demos/together-night.png)

*离线小剧场把双方画面并排展示。下载 `YIERBUBU-scenes.html` 后用浏览器打开，无需安装或配对。可以交换发起方、拖动进度条、自动轮播。演示中的专注倒计时缩短为 3 秒。*

## 和原项目有什么不同

| 场景 | 原作保留的体验 | 双人陪伴版新增 |
| --- | --- | --- |
| 日常工作 | 透明置顶、按键投影、角色换班、待机动画 | 显示伙伴的活跃状态，按需分享当天键鼠总量 |
| 想打个招呼 | 在本机摸头、触发动作 | 发消息、隔空击掌、投喂奶茶，提醒对方喝水、吃饭或下班 |
| 一起休息 | 单人桌宠自由待机 | 双人小剧场、猜拳、台球、共同活动 |

## 第一次配对

1. 双方从[本分支的发布页](https://github.com/twerwer/YIERBUBU/releases/latest)下载对应系统的安装包。Windows x64 选 `-setup.exe`，macOS 选 `_universal.dmg`，Ubuntu amd64 选 `.deb`。只想单人使用，启动后即可停在这一步。
2. 各自右键桌宠，打开 **双人房间**，填写昵称、选择角色。在 **连接设置** 里确认双方使用同一个服务地址。
3. 一方点击 **创建房间**，私下把 9 位邀请码发给对方。另一方在 10 分钟内点击 **加入房间** 并输入邀请码。房主确认昵称后点击 **同意配对**。
4. 在聊天区打开 **动作**，选择小剧场，或从 **一起做点事** 发出邀请。

> 安装前请留意，本分支沿用原作的应用名称和部分应用标识，安装可能覆盖已有版本或共用设置。若已安装原版，建议先备份配置。新互动需要双方客户端和配对服务都支持，按钮不可用时请先核对三端版本。

## 两个人可以做什么

**双人小剧场**有 8 段互动。飞吻、投喂奶茶、抢鸡腿、隔空击掌都能手动触发。偷偷看你、哈欠传染、一起摇摆、摸鱼被发现还可以在两人空闲时自动播放。可在 **陪伴选项** 中关闭自动播放。

| 共同活动 | 接受邀请后 |
| --- | --- |
| 一起专注 | 两端共用 5、25 或 45 分钟的倒计时，结束后一起庆祝 |
| 一起下班 | 挥手告别，离开工位，应用继续运行 |
| 互道晚安 | 互送爱心，戴上睡帽入睡 |

共同活动邀请 60 秒后失效。对方可以拒绝，发起人可以取消。下班或晚安后，两个人可以各自决定什么时候回到工位。

## 连接与隐私

- **活跃状态**默认开启。同步打字节奏时会发送短时按键次数，对方看到的键帽由本地随机选择。不会把具体键码、输入的文字或鼠标坐标作为活跃状态发给对方。今日键鼠总量默认不共享。
- **聊天**会把你主动发送的内容经配对服务转给伙伴。聊天记录保存在本机，仓库提供的服务端只持久化已确认的配对信息，不保存聊天记录。
- **网络**预设配对地址使用明文 `ws://`，请勿发送敏感信息。跨公网使用建议[自行部署服务](server/README.md)，通过 TLS 反向代理提供 `wss://`。使用 WSS 时服务端仍可读取中转内容。

## 从源码运行

使用 Node.js 22。在项目根目录安装依赖并启动网页预览。

```sh
git clone https://github.com/twerwer/YIERBUBU.git
cd YIERBUBU
npm ci
npm run dev
```

打开 [桌宠预览](http://127.0.0.1:1420/) 或 [动作预览](http://127.0.0.1:1420/preview.html)。要在一台机器上测试双人功能，另开一个终端执行 `npm run pair:server`，用两个独立的浏览器用户配置打开 [双人房间](http://127.0.0.1:1420/duo.html)，将两边的服务地址设为 `ws://127.0.0.1:1431/pair`。

| 命令 | 用途 |
| --- | --- |
| `npm run demo:scenes` | 在根目录生成可独立打开的 `双人小剧场.html` |
| `npm test` | 测试动画、交互、配对服务和小游戏 |
| `npm run build` | 检查 TypeScript 并构建前端 |
| `npm run tauri:dev` | 启动桌面调试版，先停止单独运行的 Vite 服务 |
| `npm run tauri:build` | 为当前系统构建桌面安装包 |

桌面开发还需 Rust 和 [Tauri 2 系统依赖](https://v2.tauri.app/start/prerequisites/)。macOS 的全局键鼠响应需要相应的系统权限。Ubuntu 建议使用 Xorg，Wayland 下全局输入能力受限。

## 致谢与贡献

感谢 [RedIce007](https://github.com/RedIce007/YIERBUBU) 提供原始桌宠、角色动画和跨平台框架。代码沿用 [MIT 许可证](LICENSE)，保留原作者版权声明。角色形象及第三方素材的权利归各自权利人所有。

改进双人互动时，请将 Pull Request 的目标设为 [twerwer/YIERBUBU 的 main 分支](https://github.com/twerwer/YIERBUBU/pulls)。附上测试步骤或演示截图时，请遮挡邀请码、聊天内容和个人信息。
