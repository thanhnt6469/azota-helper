// Background script cho À Zố Tà
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    // Extension được cài đặt lần đầu
    console.log('À Zố Tà đã được cài đặt');
    
    // Set mặc định tắt thông báo (minimalMode = true)
    chrome.storage.local.set({ minimalMode: true }, () => {
      console.log('Minimal mode set to true by default');
    });
  }
});

// Lắng nghe messages từ content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'getApiKey') {
    chrome.storage.sync.get(['geminiApiKey'], (result) => {
      sendResponse({ apiKey: result.geminiApiKey });
    });
    return true; // Giữ message channel mở cho async response
  }
  
  if (request.action === 'togglePause') {
    // Lưu trạng thái pause vào storage
    chrome.storage.local.set({ isPaused: request.isPaused }, () => {
      // Gửi message đến tất cả content scripts
      chrome.tabs.query({ url: "https://azota.vn/*" }, (tabs) => {
        tabs.forEach(tab => {
          chrome.tabs.sendMessage(tab.id, {
            action: 'pauseStateChanged',
            isPaused: request.isPaused
          }).catch(() => {
            // Ignore errors if tab doesn't have content script
          });
        });
      });
    });
    sendResponse({ success: true });
    return true;
  }
  
  if (request.action === 'getPauseState') {
    chrome.storage.local.get(['isPaused'], (result) => {
      sendResponse({ isPaused: result.isPaused || false });
    });
    return true;
  }
});

// Lắng nghe command từ keyboard shortcut
chrome.commands.onCommand.addListener((command) => {
  console.log('Command received:', command);
  
  if (command === 'pause-extension') {
    console.log('Pausing extension');
    // Lưu trạng thái pause vào storage
    chrome.storage.local.set({ isPaused: true });
    
    // Gửi message đến tất cả content scripts
    chrome.tabs.query({ url: "https://azota.vn/*" }, (tabs) => {
      console.log('Found tabs:', tabs.length);
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, {
          action: 'pauseStateChanged',
          isPaused: true
        }).then(() => {
          console.log('Pause message sent to tab:', tab.id);
        }).catch((error) => {
          console.log('Error sending pause message to tab:', tab.id, error);
        });
      });
    });
  }
  
  if (command === 'resume-extension') {
    console.log('Resuming extension');
    // Lưu trạng thái resume vào storage
    chrome.storage.local.set({ isPaused: false });
    
    // Gửi message đến tất cả content scripts
    chrome.tabs.query({ url: "https://azota.vn/*" }, (tabs) => {
      console.log('Found tabs:', tabs.length);
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, {
          action: 'pauseStateChanged',
          isPaused: false
        }).then(() => {
          console.log('Resume message sent to tab:', tab.id);
        }).catch((error) => {
          console.log('Error sending resume message to tab:', tab.id, error);
        });
      });
    });
  }
});

// Xoá overlay khi nhấn phím tắt
chrome.commands.onCommand.addListener(async (command) => {
  if (command === "remove-overlay") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        document.querySelectorAll('.cdk-overlay-backdrop, .cdk-overlay-pane').forEach(el => el.remove());
      }
    });
  }
});
