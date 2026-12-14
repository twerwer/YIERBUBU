import './settings.css';
import {mountAppearancePanel} from './appearancePanel';
import './companionPanel';
import {
  formatVersion,
  tauri,
  type LinuxInputStatus,
  type MacosInputStatus,
  type ManualCheckResult,
  type PetPreferences,
  type PetSettings,
  type PreferenceChange,
  type UpdateMode,
} from './desktopApi';
import { defaultKeyboardLayout, isKeyboardLayout } from './keyboard';

const form = document.querySelector<HTMLFormElement>('#settings')!;
mountAppearancePanel(document.querySelector<HTMLElement>('#appearance-customization')!);
const fields = document.querySelector<HTMLFieldSetElement>('#settings-fields')!;
const status = document.querySelector<HTMLParagraphElement>('#settings-status')!;
const appVersionLabel = document.querySelector<HTMLSpanElement>('#app-version')!;
const updateCheckAction = document.querySelector<HTMLButtonElement>('#update-check-action')!;
const updateCheckLatest = document.querySelector<HTMLSpanElement>('#update-check-latest')!;
const updateMessage = document.querySelector<HTMLParagraphElement>('#update-message')!;
const updateModeSelect = document.querySelector<HTMLSelectElement>('#update-mode')!;
const ranges = (['scale', 'opacity'] as const).map((kind) => ({
  kind,
  input: document.querySelector<HTMLInputElement>(`#pet-${kind}`)!,
  output: document.querySelector<HTMLOutputElement>(`#${kind}-value`)!,
}));
const deviceDirection = document.querySelector<HTMLSelectElement>('#device-direction')!;
const keyboardLayout = document.querySelector<HTMLSelectElement>('#keyboard-layout')!;
const gameMode = document.querySelector<HTMLElement>('#game-mode')!;
const gameModeAction = document.querySelector<HTMLButtonElement>('#game-mode-action')!;
const gameModeActive = document.querySelector<HTMLSpanElement>('#game-mode-active')!;
const gameModeStatus = document.querySelector<HTMLParagraphElement>('#game-mode-status')!;
const gameModeDialog = document.querySelector<HTMLDialogElement>('#game-mode-dialog')!;
const macosInput = document.querySelector<HTMLDivElement>('#macos-input')!;
const macosInputAction = document.querySelector<HTMLButtonElement>('#macos-input-action')!;
const macosInputStatus = document.querySelector<HTMLParagraphElement>('#macos-input-status')!;
const macosOverFullscreen = document.querySelector<HTMLDivElement>('#macos-over-fullscreen')!;
const linuxInputStatus = document.querySelector<HTMLParagraphElement>('#linux-input-status')!;
const linuxInputLabels: Record<LinuxInputStatus, string> = {
  running: 'X11 全局键鼠同步已就绪，可通过桌宠右键菜单暂停。',
  wayland: '当前为 Wayland 会话，仅响应桌宠窗口内的键鼠。要在其他应用输入时同步动作，请注销后在登录界面选择「Ubuntu on Xorg」。窗口置顶和位置恢复也可能受 Wayland 限制。',
  unavailable: '无法启动全局键鼠同步。请确认使用「Ubuntu on Xorg」会话，并已安装 libx11-6 和 libxi6，然后重新打开应用。',
};
const macosInputLabels: Record<MacosInputStatus, { action?: string; detail: string }> = {
  running: { action: '暂停', detail: '桌宠可在后台响应键鼠。' },
  paused: { action: '恢复', detail: '全局键鼠同步已暂停。' },
  needsPermission: {
    action: '请求授权',
    detail: '请在系统设置的「隐私与安全性 → 输入监控」中允许 YIERBUBU。若系统提示，请重新打开应用。',
  },
  unavailable: { action: '重试', detail: '暂时无法开启键鼠同步，请重试或重新打开应用。' },
  unsupported: { detail: '全局键鼠同步需要 macOS 10.15 或更高版本。' },
};
let macosInputState: MacosInputStatus | undefined;
let macosInputUpdating = false;
let macosInputRefreshPending = false;
let updateChecking = false;
let saving = Promise.resolve();
let settingsTab='appearance',gameModeSupported=false;

function isUpdateMode(value: string): value is UpdateMode {
  return value === 'manual' || value === 'auto';
}

function showUpdateMessage(text: string, tone: 'info' | 'error'): void {
  updateMessage.textContent = text;
  updateMessage.dataset.tone = tone;
  updateMessage.hidden = false;
}

function clearUpdateMessage(): void {
  updateMessage.textContent = '';
  delete updateMessage.dataset.tone;
  updateMessage.hidden = true;
}

function resetUpdateCheckButton(): void {
  updateCheckLatest.hidden = true;
  updateCheckAction.hidden = false;
  updateCheckAction.disabled = false;
  updateCheckAction.textContent = '检查更新';
}

async function runUpdateCheck(): Promise<void> {
  if (!tauri || updateChecking) return;
  updateChecking = true;
  clearUpdateMessage();
  updateCheckLatest.hidden = true;
  updateCheckAction.hidden = false;
  updateCheckAction.disabled = true;
  updateCheckAction.textContent = '检查中…';
  try {
    const result = await tauri.core.invoke<ManualCheckResult>('check_for_updates');
    if (result.status === 'upToDate') {
      updateCheckAction.hidden = true;
      updateCheckLatest.hidden = false;
      clearUpdateMessage();
    } else if (result.status === 'available') {
      resetUpdateCheckButton();
      showUpdateMessage(`发现新版本 ${formatVersion(result.version)}`, 'info');
    } else {
      resetUpdateCheckButton();
      showUpdateMessage(result.message || '检查更新失败，请检查网络后重试', 'error');
    }
  } catch (error) {
    console.error('failed to check for updates', error);
    resetUpdateCheckButton();
    showUpdateMessage('检查更新失败，请检查网络后重试', 'error');
  } finally {
    updateChecking = false;
  }
}

function displayPercentage(input: HTMLInputElement, output: HTMLOutputElement): void {
  const label = `${input.value}%`;
  output.value = label;
  input.setAttribute('aria-valuetext', label);
}

function displayPreferences(preferences: PetPreferences, autostart: boolean, overFullscreen?: boolean): void {
  for (const { kind, input, output } of ranges) {
    input.value = String(preferences[kind]);
    displayPercentage(input, output);
  }
  deviceDirection.value = String(preferences.devicesFacePet);
  keyboardLayout.value = isKeyboardLayout(preferences.keyboardLayout)
    ? preferences.keyboardLayout : defaultKeyboardLayout;
  updateModeSelect.value = isUpdateMode(preferences.updateMode) ? preferences.updateMode : 'manual';
  macosOverFullscreen.hidden = overFullscreen === undefined;
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="radio"], input[type="checkbox"]')) {
    if (input.name === 'autostart' || input.name === 'overFullscreen') {
      input.checked = (input.name === 'autostart' ? autostart : overFullscreen) === true;
      continue;
    }
    const value = preferences[input.name as keyof PetPreferences];
    input.checked = input.type === 'radio' ? input.value === String(value) : value === true;
  }
}

function showError(message: string, error?: unknown): void {
  if (error) console.error(message, error);
  status.textContent = message;
  status.hidden = false;
}

async function loadSettings(): Promise<void> {
  if (!tauri) {
    showError('请从桌宠打开设置。');
    return;
  }
  try {
    const { appVersion, preferences, autostart, gameMode: gameModeEnabled, macosInput, macosInputDiagnostics, overFullscreen, linuxInput } =
      await tauri.core.invoke<PetSettings>('get_pet_settings');
    appVersionLabel.textContent = `当前版本 ${formatVersion(appVersion)}`;
    displayPreferences(preferences, autostart, overFullscreen);
    displayMacosInput(macosInput);
    displayInputDiagnostics(macosInputDiagnostics);
    gameModeSupported = gameModeEnabled !== undefined;
    gameMode.hidden = !gameModeSupported || settingsTab !== 'advanced';
    gameModeAction.hidden = gameModeEnabled === true;
    gameModeActive.hidden = gameModeEnabled !== true;
    linuxInputStatus.hidden = linuxInput === undefined;
    linuxInputStatus.textContent = linuxInput === undefined ? '' : linuxInputLabels[linuxInput];
    fields.disabled = false;
  } catch (error) {
    showError('读取设置失败。', error);
  }
}

gameModeAction.addEventListener('click', () => {
  gameModeStatus.textContent = '';
  gameModeDialog.showModal();
});

gameModeDialog.addEventListener('submit', async (event) => {
  if (!tauri || event.submitter?.getAttribute('value') !== 'restart') return;
  event.preventDefault();
  fields.disabled = true;
  gameModeDialog.close();
  gameModeStatus.textContent = '正在请求 Windows 管理员权限…';
  try {
    await saving;
    await tauri.core.invoke('restart_in_game_mode');
  } catch (error) {
    gameModeStatus.textContent = typeof error === 'string' ? error : '无法重启 YIERBUBU，请重试。';
    fields.disabled = false;
    gameModeAction.focus();
  }
});

function displayMacosInput(state: MacosInputStatus | undefined): void {
  macosInputState = state;
  macosInput.hidden = state === undefined;
  if (state === undefined) return;
  const { action, detail } = macosInputLabels[state];
  macosInputAction.hidden = action === undefined;
  macosInputAction.textContent = action ?? '';
  macosInputStatus.textContent = detail;
}

function displayInputDiagnostics(value:PetSettings['macosInputDiagnostics']):void {
  const info=document.querySelector<HTMLElement>('#macos-input-diagnostics')!;
  info.hidden=!value;
  if(!value)return;
  const counts=`本次启动已收到：键盘 ${value.keyboardEvents} 次，鼠标 ${value.mouseEvents} 次。`;
  const hint=value.secureInput===true?'系统安全输入已开启，会阻止全局键盘事件；请退出密码输入框，或检查终端的“安全键盘输入”选项后重试。':
    value.keyboardEvents===0 && value.mouseEvents>0?'尚未收到键盘事件。请在其他应用输入后刷新；若仍为 0，请重新开启输入监控权限并退出重开桌宠。':
    '可在其他应用输入几个字，再回这里刷新检测。这里只统计事件数量，不保存输入内容。';
  info.textContent=counts+hint;
}

async function updateMacosInput(enabled?: boolean): Promise<void> {
  if (!tauri || macosInputState === undefined) return;
  const refreshing = enabled === undefined;
  if (macosInputUpdating) {
    if (refreshing) macosInputRefreshPending = true;
    return;
  }
  macosInputUpdating = true;
  macosInputAction.disabled = true;
  try {
    if (refreshing) {
      const settings = await tauri.core.invoke<PetSettings>('get_pet_settings');
      displayMacosInput(settings.macosInput);
      displayInputDiagnostics(settings.macosInputDiagnostics);
    } else {
      displayMacosInput(await tauri.core.invoke<MacosInputStatus>('set_macos_input', { enabled }));
      const settings=await tauri.core.invoke<PetSettings>('get_pet_settings');
      displayInputDiagnostics(settings.macosInputDiagnostics);
      status.hidden = true;
    }
  } catch (error) {
    showError(refreshing ? '读取键鼠同步状态失败。' : '更新键鼠同步状态失败。', error);
  } finally {
    macosInputUpdating = false;
    macosInputAction.disabled = false;
    if (macosInputRefreshPending) {
      macosInputRefreshPending = false;
      void updateMacosInput();
    }
  }
}

window.addEventListener('focus', () => {
  void updateMacosInput();
});

macosInputAction.addEventListener('click', () => {
  void updateMacosInput(macosInputState !== 'running');
});
document.querySelector('#macos-input-refresh')!.addEventListener('click',()=>void updateMacosInput());

function preferenceFor(input: EventTarget | null): PreferenceChange | undefined {
  if (input === updateModeSelect && isUpdateMode(updateModeSelect.value)) {
    return { kind: 'updateMode', value: updateModeSelect.value };
  }
  if (input === deviceDirection) return { kind: 'devicesFacePet', value: deviceDirection.value === 'true' };
  if (input === keyboardLayout && isKeyboardLayout(keyboardLayout.value)) {
    return { kind: 'keyboardLayout', value: keyboardLayout.value };
  }
  if (!(input instanceof HTMLInputElement)) return;
  switch (input.name) {
    case 'character':
      return { kind: 'character', value: input.value === '布布' ? '布布' : '一二' };
    case 'alwaysOnTop':
      return { kind: 'alwaysOnTop', value: input.checked };
    case 'keyProjection':
      return { kind: 'keyProjection', value: input.checked };
    case 'autostart':
    case 'overFullscreen':
      return { kind: input.name, value: input.checked };
  }
}

async function savePreference(change: PreferenceChange): Promise<boolean> {
  try {
    await tauri?.core.invoke('set_pet_preference', { change });
    status.hidden = true;
    return true;
  } catch (error) {
    showError('保存设置失败。', error);
    return false;
  }
}

for (const { kind, input, output } of ranges) {
  let pending: number | undefined;
  let queued = false;
  input.addEventListener('input', () => {
    displayPercentage(input, output);
    pending = input.valueAsNumber;
    if (queued) return;
    queued = true;
    saving = saving.then(async () => {
      // 拖动快于设置更新时，跳过中间值，保留最后一次选择。
      while (pending !== undefined) {
        const value = pending;
        pending = undefined;
        await savePreference({ kind, value });
      }
      queued = false;
    });
  });
}

updateCheckAction.addEventListener('click', () => {
  void runUpdateCheck();
});

form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('change', (event) => {
  const change = preferenceFor(event.target);
  if (!change) return;
  const fullscreenInput=change.kind==='overFullscreen'?event.target as HTMLInputElement:null;
  if(fullscreenInput)fullscreenInput.disabled=true;
  saving = saving.then(async () => {
    try {
      const ok = await savePreference(change);
      if(!ok && fullscreenInput){
        // Show the native state after rollback, while keeping the error message visible.
        try {
          const settings=await tauri?.core.invoke<PetSettings>('get_pet_settings');
          if(settings)fullscreenInput.checked=settings.overFullscreen===true;
        } catch { /* Keep the visible error if native settings are unavailable. */ }
      }
      if (ok && change.kind === 'updateMode' && change.value === 'auto') {
        void runUpdateCheck();
      }
    } finally {
      if(fullscreenInput)fullscreenInput.disabled=false;
    }
  });
});

void tauri?.window.getCurrentWindow().listen<PetPreferences>('pet-preferences', ({ payload }) => {
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="radio"][name="character"]')) {
    input.checked = input.value === payload.character;
  }
}).catch(console.error);

void loadSettings();
function openCompanionPanel(mode:'room'|'chat'){
  if(tauri)void tauri.core.invoke('open_duo_window',{mode}).catch(()=>{status.hidden=false;status.textContent='需要重启更新后的开发程序';});
  else window.open(`/duo.html?panel=${mode}`,'_blank','noopener');
}
document.querySelector('#open-duo')?.addEventListener('click',()=>openCompanionPanel('room'));
document.querySelector('#open-duo-chat')?.addEventListener('click',()=>openCompanionPanel('chat'));
function setSettingsTab(tab:string){
  settingsTab=tab;
  for(const panel of document.querySelectorAll<HTMLElement>('[data-settings-panel]')){
    panel.hidden=panel.dataset.settingsPanel!==tab || (panel.id==='game-mode' && !gameModeSupported);
  }
  for(const button of document.querySelectorAll<HTMLButtonElement>('[data-settings-tab]'))button.setAttribute('aria-pressed',String(button.dataset.settingsTab===tab));
}
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-settings-tab]'))button.addEventListener('click',()=>setSettingsTab(button.dataset.settingsTab!));
setSettingsTab('appearance');
