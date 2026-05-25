const state = {
  file: null,
  config: null,
};

const dropzone = document.querySelector('#dropzone');
const fileInput = document.querySelector('#fileInput');
const fileMeta = document.querySelector('#fileMeta');
const providerSelect = document.querySelector('#providerSelect');
const providerInfo = document.querySelector('#providerInfo');
const runButton = document.querySelector('#runButton');
const copyButton = document.querySelector('#copyButton');
const status = document.querySelector('#status');
const result = document.querySelector('#result');

initialize().catch((error) => {
  setStatus(error.message || '初期化に失敗しました', true);
});

async function initialize() {
  const response = await fetch('/api/config');
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || '設定取得に失敗しました');
  }

  state.config = payload.providers;
  renderProviderOptions();
  bindEvents();
  updateProviderInfo();
}

function bindEvents() {
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0] || null;
    applyFile(file);
  });

  ['dragenter', 'dragover'].forEach((eventName) => {
    dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropzone.classList.add('is-dragover');
    });
  });

  ['dragleave', 'drop'].forEach((eventName) => {
    dropzone.addEventListener(eventName, (event) => {
      event.preventDefault();
      dropzone.classList.remove('is-dragover');
    });
  });

  dropzone.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0] || null;
    applyFile(file);
  });

  providerSelect.addEventListener('change', updateProviderInfo);
  runButton.addEventListener('click', runOcr);
  copyButton.addEventListener('click', copyResult);
}

function renderProviderOptions() {
  providerSelect.innerHTML = '';

  for (const [providerId, provider] of Object.entries(state.config)) {
    const option = document.createElement('option');
    option.value = providerId;
    option.textContent = provider.label;
    providerSelect.append(option);
  }
}

function updateProviderInfo() {
  const provider = state.config?.[providerSelect.value];
  if (!provider) {
    providerInfo.textContent = '';
    return;
  }

  providerInfo.textContent =
    `設定モデル: ${provider.model} / APIキー: ${provider.enabled ? '設定済み' : '未設定'}`;
}

function applyFile(file) {
  if (!file) {
    return;
  }

  if (!isSupportedFile(file)) {
    setStatus('PDF または対応画像ファイルを選択してください', true);
    return;
  }

  state.file = file;
  fileMeta.classList.remove('empty');
  fileMeta.textContent = `${file.name} (${formatBytes(file.size)})`;
  setStatus('ファイルを設定しました');
}

async function runOcr() {
  if (!state.file) {
    setStatus('先にファイルを設定してください', true);
    return;
  }

  const provider = providerSelect.value;
  const providerConfig = state.config?.[provider];
  if (!providerConfig?.enabled) {
    setStatus('選択中プロバイダーのAPIキーが .env に設定されていません', true);
    return;
  }

  runButton.disabled = true;
  result.textContent = 'OCRを実行しています...';
  setStatus('OCR実行中');

  try {
    const base64 = await readFileAsBase64(state.file);
    const response = await fetch('/api/ocr', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        provider,
        fileName: state.file.name,
        mimeType: state.file.type,
        base64,
      }),
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || 'OCR に失敗しました');
    }

    result.textContent = payload.text || 'テキストを抽出できませんでした。';
    setStatus(`完了: ${payload.provider} / ${payload.model}`);
  } catch (error) {
    result.textContent = 'エラーが発生しました。';
    setStatus(error.message || 'OCR に失敗しました', true);
  } finally {
    runButton.disabled = false;
  }
}

async function copyResult() {
  try {
    await navigator.clipboard.writeText(result.textContent || '');
    setStatus('結果をコピーしました');
  } catch {
    setStatus('コピーに失敗しました', true);
  }
}

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle('is-error', isError);
}

function isSupportedFile(file) {
  const name = file.name.toLowerCase();
  return (
    file.type === 'application/pdf' ||
    file.type.startsWith('image/') ||
    name.endsWith('.pdf') ||
    name.endsWith('.png') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.webp') ||
    name.endsWith('.gif')
  );
}

function formatBytes(size) {
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1];
      if (!base64) {
        reject(new Error('ファイルの読み込みに失敗しました'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました'));
    reader.readAsDataURL(file);
  });
}
