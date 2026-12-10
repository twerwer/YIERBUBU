import './companionPanel.css';
import { companionKeys, defaultCompanionSettings, normalizeCompanion, readLocal, writeLocal, type CompanionSettings } from './companion';

const panel = document.querySelector<HTMLElement>('#companion-panel');
if (panel) {
  panel.innerHTML = `<h2>喝水与下班提醒</h2>
    <p>提醒通过桌宠气泡显示，需要程序保持运行。</p>
    <label><input id="water-enabled" type="checkbox">喝水提醒</label>
    <label>间隔 <input id="water-minutes" type="number" min="1" max="180" step="1"> 分钟</label>
    <button id="water-ack" type="button">喝过了，重新计时</button>
    <label><input id="off-enabled" type="checkbox">下班提醒</label>
    <label>每天下班时间 <input id="off-time" type="time" required></label>
    <div class="companion-actions"><button id="test-water" type="button">测试喝水提醒</button><button id="test-off" type="button">测试下班提醒</button></div>
    <p>下班提醒每天一次，按电脑本地时间触发；当前不区分节假日。</p>
    <p id="companion-status" role="status"></p>`;
  const select = (id: string) => panel.querySelector<HTMLInputElement>(`#${id}`)!;
  const status = panel.querySelector('#companion-status')!;
  function display() {
    const s = normalizeCompanion(readLocal(companionKeys.settings, defaultCompanionSettings));
    select('water-minutes').value = String(s.waterMinutes);
    select('off-time').value = s.offTime;
    select('water-enabled').checked = s.waterEnabled;
    select('off-enabled').checked = s.offEnabled;
  }
  function save(override: Partial<CompanionSettings> = {}) {
    if (!select('water-minutes').checkValidity() || !select('off-time').checkValidity()) { status.textContent = '请输入 1–180 分钟及有效下班时间。'; return; }
    const previous = normalizeCompanion(readLocal(companionKeys.settings, defaultCompanionSettings));
    const value = normalizeCompanion({ ...previous, waterEnabled: select('water-enabled').checked, waterMinutes: Number(select('water-minutes').value), offEnabled: select('off-enabled').checked, offTime: select('off-time').value, ...override });
    status.textContent = writeLocal(companionKeys.settings, value) ? '已保存。' : '保存失败，请检查本地存储空间。';
    window.dispatchEvent(new Event('companion-settings'));
  }
  panel.addEventListener('change', () => save());
  panel.querySelector('#water-ack')!.addEventListener('click', () => save({ waterAckAt: Date.now() }));
  for (const kind of ['water','off']) panel.querySelector(`#test-${kind}`)!.addEventListener('click', () => {
    const lease = readLocal(companionKeys.lease, {until:0});
    if (lease.until < Date.now()) { status.textContent = '请先打开桌宠或主预览页面，再测试提醒。'; return; }
    writeLocal(companionKeys.command, {kind, at:Date.now()});
    window.dispatchEvent(new Event('companion-command'));
    status.textContent = '已发送测试提醒，请查看桌宠气泡。';
  });
  window.addEventListener('storage', e => { if (e.key === companionKeys.settings) display(); });
  display();
}
