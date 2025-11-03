// Simple API Key Manager embedded in content script
class SimpleApiKeyManager {
  constructor() {
    this.apiKeys = [];
    this.currentKeyIndex = 0;
    this.maxRetries = 3;
    this.retryCount = 0;
  }

  async init() {
    await this.loadApiKeys();
    await this.loadCurrentKeyIndex();
  }

  async loadApiKeys() {
    try {
      console.log('Attempting to load API keys from file...');
      
      // Đọc file api-keys.txt
      const response = await fetch(chrome.runtime.getURL('api-keys.txt'));
      
      if (!response.ok) {
        throw new Error(`Failed to fetch api-keys.txt: ${response.status} ${response.statusText}`);
      }
      
      const text = await response.text();
      console.log('Raw file content length:', text.length);
      console.log('Raw file content:', text);
      
      // Parse các dòng, loại bỏ comment và dòng trống
      this.apiKeys = text
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && !line.startsWith('#') && !line.startsWith('//'))
        .filter(line => line.startsWith('AIzaSy')); // Chỉ lấy các key hợp lệ
      
      console.log('Loaded API keys:', this.apiKeys.length);
      console.log('API keys:', this.apiKeys);
      
      if (this.apiKeys.length === 0) {
        console.error('No valid API keys found in api-keys.txt');
        console.error('File content:', text);
        throw new Error('No API keys found in api-keys.txt file');
      }
    } catch (error) {
      console.error('Error loading API keys:', error);
      throw error;
    }
  }

  async loadCurrentKeyIndex() {
    try {
      const result = await new Promise(resolve => 
        chrome.storage.local.get(['currentKeyIndex'], resolve)
      );
      this.currentKeyIndex = result.currentKeyIndex || 0;
      
      // Đảm bảo index không vượt quá số lượng key
      if (this.currentKeyIndex >= this.apiKeys.length) {
        this.currentKeyIndex = 0;
        await this.saveCurrentKeyIndex();
      }
    } catch (error) {
      console.error('Error loading current key index:', error);
      this.currentKeyIndex = 0;
    }
  }

  async saveCurrentKeyIndex() {
    try {
      await new Promise(resolve => 
        chrome.storage.local.set({ currentKeyIndex: this.currentKeyIndex }, resolve)
      );
    } catch (error) {
      console.error('Error saving current key index:', error);
    }
  }

  getCurrentApiKey() {
    if (this.apiKeys.length === 0) {
      throw new Error('Không có API key. Vui lòng thêm API key vào file api-keys.txt');
    }
    return this.apiKeys[this.currentKeyIndex];
  }

  async rotateToNextKey() {
    this.retryCount++;
    
    if (this.retryCount >= this.maxRetries) {
      console.error('Max retries reached, cannot rotate to next key');
      return false;
    }

    this.currentKeyIndex = (this.currentKeyIndex + 1) % this.apiKeys.length;
    await this.saveCurrentKeyIndex();
    
    console.log(`Rotated to API key index: ${this.currentKeyIndex}`);
    return true;
  }

  async handleApiError(error) {
    console.log('API Error detected:', error);
    
    // Kiểm tra nếu là lỗi API key (400, 403, 429)
    if (error.message.includes('API Error: 400') || 
        error.message.includes('API Error: 403') || 
        error.message.includes('API Error: 429')) {
      
      console.log('API key error detected, attempting to rotate...');
      
      const rotated = await this.rotateToNextKey();
      if (rotated) {
        console.log('Successfully rotated to next API key');
        return true; // Đã chuyển key, có thể thử lại
      }
    }
    
    return false; // Không thể chuyển key hoặc không phải lỗi key
  }

  resetRetryCount() {
    this.retryCount = 0;
  }

  formatApiKey(key) {
    if (!key || key.length < 20) {
      return key || 'Unknown';
    }
    // Hiển thị 8 ký tự đầu + ... + 8 ký tự cuối
    const start = key.substring(0, 8);
    const end = key.substring(key.length - 8);
    return `${start}...${end}`;
  }

  getKeyInfo() {
    return {
      totalKeys: this.apiKeys.length,
      currentIndex: this.currentKeyIndex,
      currentKey: this.formatApiKey(this.getCurrentApiKey()),
      retryCount: this.retryCount
    };
  }
}

// Content script cho À Zố Tà
class AzotaGeminiHelper {
  constructor() {
    this.apiKeyManager = null;
    this.isProcessing = false;
    this.currentQuestionId = null;
    this.isPaused = false;
    this.pauseIndicator = null;
    this.minimalMode = false;
    this.submitButtonElement = null; // Element button "Nộp bài"
    this.init();
  }

  async init() {
    // Khởi tạo API Key Manager
    await this.initApiKeyManager();
    
    // Kiểm tra trạng thái pause từ storage
    await this.checkPauseState();
    await this.loadMinimalMode();
    
    // Lắng nghe messages từ background script
    this.setupMessageListener();
    
    // Thêm event listener cho click vào đáp án
    this.addAnswerClickListener();
    
    // Tìm element button "Nộp bài" (có thể tìm lại sau)
    this.findSubmitButtonElement();
    
    // Tìm lại button mỗi 2 giây để đảm bảo tìm được button được tạo động
    setInterval(() => {
      if (!this.submitButtonElement) {
        this.findSubmitButtonElement();
      }
    }, 2000);
    
    // Debug: hiển thị tất cả element có thể click
    setTimeout(() => {
      this.debugPageElements();
    }, 2000);
  }

  async initApiKeyManager() {
    try {
      console.log('Starting API Key Manager initialization...');
      
      // Tạo ApiKeyManager trực tiếp thay vì load script
      this.apiKeyManager = new SimpleApiKeyManager();
      await this.apiKeyManager.init();
      
      console.log('API Key Manager initialized:', this.apiKeyManager.getKeyInfo());
    } catch (error) {
      console.error('Error initializing API Key Manager:', error);
      // Không fallback, chỉ log ra console
      this.apiKeyManager = null;
      console.log('API Key Manager initialization failed, extension will not work properly');
    }
  }

  async loadMinimalMode() {
    try {
      const result = await new Promise(resolve => chrome.storage.local.get(['minimalMode'], resolve));
      // Mặc định tắt thông báo (minimalMode = true)
      this.minimalMode = result.minimalMode ?? true;
      console.log('Minimal mode loaded:', this.minimalMode);
    } catch (e) {
      console.warn('Cannot load minimalMode:', e);
      // Nếu không load được, mặc định tắt thông báo
      this.minimalMode = true;
    }
  }
  
  debugPageElements() {
    console.log('=== DEBUG PAGE ELEMENTS ===');
    
    // Tìm tất cả element có thể là câu hỏi
    const questionSelectors = [
      '.question-standalone-main-content',
      '.question-container', 
      '.question-item',
      '[class*="question"]',
      '.quiz-item',
      '.test-item'
    ];
    
    questionSelectors.forEach(selector => {
      const elements = document.querySelectorAll(selector);
      console.log(`Selector "${selector}":`, elements.length, 'elements');
      if (elements.length > 0) {
        console.log('First element:', elements[0]);
      }
    });
    
    // Tìm tất cả element có thể là đáp án
    const answerSelectors = [
      '.item-answer',
      '.answer-item', 
      '[class*="answer"]',
      '[class*="option"]',
      '.choice',
      '.option-item'
    ];
    
    answerSelectors.forEach(selector => {
      const elements = document.querySelectorAll(selector);
      console.log(`Answer selector "${selector}":`, elements.length, 'elements');
      if (elements.length > 0) {
        console.log('First answer element:', elements[0]);
      }
    });
    
    console.log('=== END DEBUG ===');
  }

  async checkPauseState() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'getPauseState' });
      console.log('Initial pause state from storage:', response);
      this.isPaused = response.isPaused || false;
      console.log('Set isPaused to:', this.isPaused);
      this.updatePauseIndicator();
    } catch (error) {
      console.error('Lỗi khi kiểm tra trạng thái pause:', error);
    }
  }

  setupMessageListener() {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      console.log('Content script received message:', request);
      if (request.action === 'pauseStateChanged' || request.action === 'togglePause') {
        console.log('Updating pause state:', this.isPaused, '->', request.isPaused);
        this.isPaused = request.isPaused;
        this.updatePauseIndicator();
        this.showNotification(
          // this.isPaused ? 'Extension đã tạm dừng (Alt+3 để tiếp tục)' : 'Extension đã tiếp tục hoạt động',
          // this.isPaused ? 'warning' : 'success'
        );
        sendResponse({ success: true });
      }

      if (request.action === 'minimalModeChanged') {
        const prev = this.minimalMode;
        this.minimalMode = Boolean(request.minimalMode);
        console.log('Minimal mode changed:', prev, '->', this.minimalMode);
        // Không hiện thông báo khi thay đổi minimalMode để tránh spam
        sendResponse({ success: true });
      }

      if (request.action === 'getApiKeyInfo') {
        if (this.apiKeyManager) {
          sendResponse({ keyInfo: this.apiKeyManager.getKeyInfo() });
        } else {
          sendResponse({ keyInfo: { totalKeys: 0, currentIndex: 0, currentKey: 'Không có key', retryCount: 0 } });
        }
      }
    });
  }

  updatePauseIndicator() {
    console.log('updatePauseIndicator called, isPaused:', this.isPaused);
    // Xóa indicator cũ nếu có
    if (this.pauseIndicator) {
      this.pauseIndicator.remove();
      this.pauseIndicator = null;
    }

    // Tạo indicator mới nếu đang pause
    if (this.isPaused) {
      console.log('Creating pause indicator');
      this.pauseIndicator = document.createElement('div');
      this.pauseIndicator.id = 'azota-pause-indicator';
      // this.pauseIndicator.innerHTML = `
      //   <div style="
      //     position: fixed;
      //     top: 20px;
      //     right: 20px;
      //     background: #ff6b6b;
      //     color: white;
      //     padding: 10px 15px;
      //     border-radius: 8px;
      //     font-family: Arial, sans-serif;
      //     font-size: 14px;
      //     font-weight: bold;
      //     z-index: 10000;
      //     box-shadow: 0 4px 12px rgba(255, 107, 107, 0.3);
      //     border: 2px solid #ff5252;
      //   ">
      //     ⏸️ EXTENSION TẠM DỪNG
      //     <br>
      //     <small style="font-size: 11px; opacity: 0.9;">Nhấn Alt+3 để tiếp tục</small>
      //   </div>
      // `;
      document.body.appendChild(this.pauseIndicator);
      
      // Ẩn dấu chấm thứ 2 khi tạm dừng
      this.hideSecondDots();
    } else {
      console.log('Not paused, no indicator needed');
      // Hiển thị lại dấu chấm thứ 2 khi tiếp tục
      this.showSecondDots();
    }
  }

  hideSecondDots() {
    // Với ảnh, chúng ta không cần ẩn dấu chấm thứ 2 vì chỉ có 1 dấu chấm
    // Hàm này giữ lại để tương thích nhưng không làm gì
    console.log('hideSecondDots called - no action needed for image-based answers');
  }

  showSecondDots() {
    // Với ảnh, chúng ta không cần hiển thị dấu chấm thứ 2 vì chỉ có 1 dấu chấm
    // Hàm này giữ lại để tương thích nhưng không làm gì
    console.log('showSecondDots called - no action needed for image-based answers');
  }

  findSubmitButtonElement() {
    // Tìm element button "Nộp bài"
    const selectors = [
      'button:contains("Nộp bài")',
      'button[class*="btn-primary"]:contains("Nộp bài")',
      'button[class*="mat-ripple"]:contains("Nộp bài")'
    ];
    
    // Tìm bằng cách duyệt qua tất cả button elements
    const buttons = document.querySelectorAll('button');
    console.log('Total buttons found:', buttons.length);
    
    for (const button of buttons) {
      const buttonText = button.textContent || '';
      console.log('Button text:', buttonText.trim());
      
      if (buttonText.includes('Nộp bài') || buttonText.includes('Nôp bài')) {
        this.submitButtonElement = button;
        console.log('Found submit button element:', buttonText.trim());
        console.log('Button HTML:', button.outerHTML);
        return;
      }
    }
    
    console.log('Submit button element not found');
    console.log('All button texts:', Array.from(buttons).map(b => b.textContent?.trim()).filter(t => t));
  }

  updateSubmitButtonDot(isError) {
    console.log('updateSubmitButtonDot called with isError:', isError);
    console.log('submitButtonElement:', this.submitButtonElement);
    
    // Cập nhật text trong button "Nộp bài" dựa trên trạng thái API
    if (this.submitButtonElement) {
      console.log('Button HTML before change:', this.submitButtonElement.outerHTML);
      
      // Tìm thẻ span chứa text "Nộp bài"
      const spanElement = this.submitButtonElement.querySelector('span');
      console.log('Span element found:', spanElement);
      
      if (spanElement) {
        const currentText = spanElement.textContent;
        //console.log('Current span text:', currentText);
        
        if (isError) {
          // Thay đổi: "Nộp bài" → "Nôp bài"
          if (currentText.includes('Nộp bài')) {
            spanElement.textContent = 'Nôp bài';
            console.log('Changed "Nộp bài" to "Nôp bài" (error)');
          } else {
            console.log('Span text does not contain "Nộp bài"');
          }
        } else {
          // Thay đổi: "Nôp bài" → "Nộp bài"
          if (currentText.includes('Nôp bài')) {
            spanElement.textContent = 'Nộp bài';
            console.log('Changed "Nôp bài" to "Nộp bài" (success)');
          } else {
            console.log('Span text does not contain "Nôp bài"');
          }
        }
      } else {
        console.log('No span element found, trying innerHTML approach');
        // Nếu không tìm thấy span, sử dụng innerHTML để thay đổi chỉ text mà giữ nguyên icon
        const currentHTML = this.submitButtonElement.innerHTML;
        console.log('Current button innerHTML:', currentHTML);
        
        if (isError) {
          if (currentHTML.includes('>Nộp bài<')) {
            const newHTML = currentHTML.replace('>Nộp bài<', '>Nôp bài<');
            this.submitButtonElement.innerHTML = newHTML;
            console.log('Changed "Nộp bài" to "Nôp bài" in button HTML (error)');
          } else {
            console.log('Button HTML does not contain ">Nộp bài<"');
          }
        } else {
          if (currentHTML.includes('>Nôp bài<')) {
            const newHTML = currentHTML.replace('>Nôp bài<', '>Nộp bài<');
            this.submitButtonElement.innerHTML = newHTML;
            console.log('Changed "Nôp bài" to "Nộp bài" in button HTML (success)');
          } else {
            console.log('Button HTML does not contain ">Nôp bài<"');
          }
        }
      }
      
      // console.log('Button HTML after change:', this.submitButtonElement.outerHTML);
    } else {
      console.log('No submit button element found, trying to find it again');
      // Thử tìm lại element nếu chưa tìm thấy
      this.findSubmitButtonElement();
      if (this.submitButtonElement) {
        console.log('Found submit button on retry, calling updateSubmitButtonDot again');
        this.updateSubmitButtonDot(isError);
      } else {
        console.log('Still no submit button found after retry');
      }
    }
  }

  addAnswerClickListener() {
    // Sử dụng event delegation để bắt click vào các đáp án
    document.addEventListener('click', (event) => {
      // Kiểm tra nếu extension đang bị pause
      if (this.isPaused) {
        this.showNotification('Extension đang tạm dừng. Nhấn Alt+Z để tiếp tục.', 'warning');
        return;
      }

      // Tìm các selector phổ biến của Azota
      const answerElement = event.target.closest('.item-answer, .answer-item, [class*="answer"], [class*="option"], .choice, .option-item');
      if (answerElement) {
        event.preventDefault();
        this.processQuestionFromAnswer(answerElement);
      }
    });
  }

  async processQuestionFromAnswer(clickedAnswerElement) {
    // Kiểm tra nếu extension đang bị pause
    if (this.isPaused) {
      this.showNotification('Extension đang tạm dừng. Nhấn Alt+Z để tiếp tục.', 'warning');
      return;
    }

    if (this.isProcessing) {
      this.showNotification('Đang xử lý câu hỏi trước đó...', 'info');
      return;
    }

    this.isProcessing = true;
    this.showNotification('Đang phân tích câu hỏi...', 'info');

    try {
      // Tìm container câu hỏi với nhiều selector khác nhau
      let questionContainer = clickedAnswerElement.closest('.question-standalone-main-content, .question-container, .question-item, [class*="question"], .quiz-item, .test-item');
      
      if (!questionContainer) {
        // Nếu không tìm thấy container, thử tìm trong toàn bộ document
        console.log('Không tìm thấy question container, thử tìm trong document...');
        
        // Tìm câu hỏi gần nhất
        const allQuestions = document.querySelectorAll('.question-standalone-main-content, .question-container, .question-item, [class*="question"], .quiz-item, .test-item');
        if (allQuestions.length > 0) {
          questionContainer = allQuestions[0];
          console.log('Tìm thấy câu hỏi:', questionContainer);
        } else {
          this.showNotification('Không tìm thấy câu hỏi trên trang', 'error');
          return;
        }
      }

      const questionId = this.getQuestionId(questionContainer);
      
      // Reset dấu chấm của câu hỏi hiện tại nếu có
      if (this.currentQuestionId && this.currentQuestionId !== questionId) {
        this.resetQuestionMarks(this.currentQuestionId);
      }

      // Reset dấu chấm của câu hỏi mới
      this.resetQuestionMarks(questionId);
      this.currentQuestionId = questionId;

      const questionData = this.extractQuestionDataFromContainer(questionContainer);
      if (!questionData || !questionData.question || questionData.answers.length === 0) {
        this.showNotification('Không tìm thấy câu hỏi hoặc đáp án', 'error');
        return;
      }

      // Gửi đến Gemini API
      const result = await this.sendToGemini(questionData);
      
      if (!result || !result.answer) {
        this.showNotification('Không thể phân tích câu hỏi', 'error');
        return;
      }
      
      console.log('API result:', result);
      console.log('Question data answers:', questionData.answers.map(ans => ans.letter));
      
      // Đánh dấu đáp án đúng bằng dấu chấm và màu sắc
      this.markCorrectAnswerWithDotAndColor(result.answer, questionData.answers);
      
      // Dấu chấm button "Nộp bài" đã được cập nhật trong sendToGemini
      
      this.showNotification(`Đã phân tích xong! Đáp án đúng: ${result.answer}`, 'success');
      
    } catch (error) {
      console.error('Lỗi khi xử lý câu hỏi:', error);
      
      // Dấu chấm button "Nộp bài" đã được cập nhật trong sendToGemini
      
      // Xử lý các loại lỗi khác nhau
      if (error.message.includes('API Error: 400')) {
        this.showNotification('API key không hợp lệ hoặc bị hết hạn', 'error');
      } else if (error.message.includes('API Error: 403')) {
        this.showNotification('API bị chặn hoặc không có quyền truy cập', 'error');
      } else if (error.message.includes('API Error: 429')) {
        this.showNotification('API bị giới hạn số lượng request', 'error');
      } else if (error.message.includes('Cấu trúc response không hợp lệ')) {
        this.showNotification('API trả về dữ liệu không đúng định dạng', 'error');
      } else {
        this.showNotification('Lỗi: ' + error.message, 'error');
      }
    } finally {
      this.isProcessing = false;
    }
  }

  getQuestionId(questionContainer) {
    // Tạo ID duy nhất cho câu hỏi dựa trên nội dung
    const questionText = questionContainer.querySelector('.question-standalone-content-box span')?.textContent?.trim();
    return questionText ? questionText.substring(0, 50) : Math.random().toString();
  }

  extractQuestionDataFromContainer(questionContainer) {
    console.log('Extracting question data from container:', questionContainer);
    
    // Tìm câu hỏi (có thể là text hoặc ảnh)
    const questionData = this.extractQuestionContent(questionContainer);
    if (!questionData) {
      console.log('Không tìm thấy nội dung câu hỏi');
      return null;
    }
    
    console.log('Loại câu hỏi:', questionData.type, 'Nội dung:', questionData.content);
    
    // Tìm các đáp án (có thể là text hoặc ảnh)
    const answers = this.extractAnswersContent(questionContainer);
    if (answers.length === 0) {
      console.log('Không tìm thấy đáp án hợp lệ');
      return null;
    }
    
    console.log('Kết quả extract:', { question: questionData, answers: answers.length });
    
    return {
      question: questionData,
      answers: answers
    };
  }

  extractQuestionContent(container) {
    // Tìm phần câu hỏi trước (không bao gồm đáp án)
    const questionSection = container.querySelector('.question-standalone-content-box, .question-content, [class*="question"]:not([class*="answer"]):not([class*="option"])');
    
    console.log('Question section found:', questionSection);
    
    if (questionSection) {
      // Thử tìm ảnh câu hỏi trong phần câu hỏi
      const questionImage = questionSection.querySelector('img, hook-image img');
      console.log('Question image in section:', questionImage);
      if (questionImage) {
        console.log('Question image URL:', questionImage.src);
        return {
          type: 'image',
          content: questionImage.src
        };
      }
    }
    
    // Fallback: tìm ảnh đầu tiên trong container (nhưng loại trừ đáp án)
    const allImages = container.querySelectorAll('img');
    console.log('All images in container:', allImages.length);
    for (let img of allImages) {
      // Kiểm tra xem ảnh này có nằm trong phần đáp án không
      const isInAnswer = img.closest('[class*="answer"], [class*="option"], .answer-item, .option-item');
      console.log('Image URL:', img.src, 'Is in answer:', !!isInAnswer);
      if (!isInAnswer) {
        console.log('Using fallback image for question:', img.src);
        return {
          type: 'image',
          content: img.src
        };
      }
    }
    
    // Nếu không có ảnh, tìm text câu hỏi
    if (questionSection) {
      const textContent = questionSection.textContent?.trim();
      if (textContent && textContent.length > 0) {
        return {
          type: 'text',
          content: textContent
        };
      }
    }
    
    // Fallback: tìm text câu hỏi trong toàn bộ container
    const questionTextSelectors = [
      '.question-standalone-content-box span',
      '.question-content span',
      '.question-text',
      '[class*="question"] span',
      '.question-standalone-content-box'
    ];
    
    for (const selector of questionTextSelectors) {
      const questionElement = container.querySelector(selector);
      if (questionElement && questionElement.textContent.trim()) {
        return {
          type: 'text',
          content: questionElement.textContent.trim()
        };
      }
    }
    
    return null;
  }

  extractAnswersContent(container) {
    const answerElements = container.querySelectorAll('.item-answer, .answer-item, [class*="answer"], [class*="option"], .choice, .option-item');
    console.log('Tìm thấy', answerElements.length, 'phần tử đáp án');
    
    const answers = [];
    const usedLetters = new Set();
    
    answerElements.forEach((element, index) => {
      const button = element.querySelector('button, [class*="button"], [class*="btn"]');
      if (!button) return;
      
        const letter = button.textContent.trim().match(/[A-D]/)?.[0] || String.fromCharCode(65 + index);
      
      // Chỉ thêm nếu chưa có đáp án với chữ cái này
      if (usedLetters.has(letter)) {
        console.log('Bỏ qua đáp án trùng lặp:', letter);
        return;
      }
      usedLetters.add(letter);
      
      // Thử tìm ảnh đáp án trước
      const answerImage = element.querySelector('hook-image img.img-docx, .answer-content img, [class*="answer"] img, img');
      if (answerImage) {
        answers.push({
          letter: letter,
          type: 'image',
          content: answerImage.src,
          element: element
        });
        console.log('Đáp án', letter, '(ảnh):', answerImage.src);
        return;
      }
      
      // Nếu không có ảnh, tìm text đáp án
      const answerTextSelectors = [
        '.answer-content span',
        '.answer-text',
        '[class*="answer"] span',
        'span'
      ];
      
      for (const selector of answerTextSelectors) {
        const answerElement = element.querySelector(selector);
        if (answerElement && answerElement.textContent.trim() && !answerElement.textContent.trim().match(/^[A-D]$/)) {
          answers.push({
            letter: letter,
            type: 'text',
            content: answerElement.textContent.trim(),
            element: element
          });
          console.log('Đáp án', letter, '(text):', answerElement.textContent.trim());
          return;
        }
      }
    });
    
    return answers;
  }

  createPrompt(questionData) {
    const questionType = questionData.question.type;
    const answerTypes = questionData.answers.map(a => a.type);
    
    let prompt = '';
    
    // Tạo prompt dựa trên loại câu hỏi
    if (questionType === 'image') {
      prompt += 'Xem ảnh câu hỏi';
    } else {
      prompt += `Câu hỏi: ${questionData.question.content}`;
    }
    
    // Tạo prompt dựa trên loại đáp án
    const hasImageAnswers = answerTypes.includes('image');
    const hasTextAnswers = answerTypes.includes('text');
    
    if (hasImageAnswers && hasTextAnswers) {
      prompt += ' và các đáp án (có cả ảnh và chữ). Chọn đáp án đúng.';
    } else if (hasImageAnswers) {
      prompt += ' và 4 đáp án dạng ảnh. Chọn đáp án đúng.';
    } else {
      prompt += ' và 4 đáp án dạng chữ. Chọn đáp án đúng.';
    }
    
    // Thêm thông tin đáp án text nếu có
    if (hasTextAnswers) {
      prompt += '\n\nCác đáp án:\n';
      questionData.answers.forEach(answer => {
        if (answer.type === 'text') {
          prompt += `${answer.letter}. ${answer.content}\n`;
        }
      });
    }
    
    prompt += '\nTrả lời: ĐÁP ÁN: [A/B/C/D]';
    
    console.log('Created prompt:', prompt);
    return prompt;
  }

  resetQuestionMarks(questionId) {
    // Tìm tất cả câu hỏi có ID tương tự và reset dấu chấm + màu sắc
    const questionContainers = document.querySelectorAll('.question-standalone-main-content');
    questionContainers.forEach(container => {
      const currentQuestionId = this.getQuestionId(container);
      if (currentQuestionId === questionId) {
        const answerElements = container.querySelectorAll('.item-answer');
        answerElements.forEach(element => {
          // Reset border-radius của button
          const buttonElement = element.querySelector('button, [class*="button"], [class*="btn"]');
          if (buttonElement) {
            // Reset border-radius về mặc định
            buttonElement.style.borderRadius = '';
          }
          
          // Không cần reset màu sắc vì không có thêm màu
        });
      }
    });
  }

  async convertImageToBase64(imageUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      
      img.onload = function() {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        // Tối ưu kích thước ảnh để giảm dung lượng
        const maxWidth = 800;
        const maxHeight = 600;
        
        let { width, height } = img;
        
        // Tính toán kích thước mới giữ nguyên tỷ lệ
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.floor(width * ratio);
          height = Math.floor(height * ratio);
        }
        
        canvas.width = width;
        canvas.height = height;
        
        // Vẽ ảnh với kích thước đã tối ưu
        ctx.drawImage(img, 0, 0, width, height);
        
        try {
          // Sử dụng JPEG với chất lượng 0.8 để giảm dung lượng
          const dataURL = canvas.toDataURL('image/jpeg', 0.8);
          // Loại bỏ phần "data:image/jpeg;base64," để chỉ lấy base64
          const base64 = dataURL.split(',')[1];
          resolve(base64);
        } catch (error) {
          reject(error);
        }
      };
      
      img.onerror = function() {
        reject(new Error('Không thể tải ảnh: ' + imageUrl));
      };
      
      img.src = imageUrl;
    });
  }

  async sendToGemini(questionData) {
    // Kiểm tra dữ liệu trước khi sử dụng
    if (!questionData || !questionData.question || !questionData.answers || !Array.isArray(questionData.answers)) {
      throw new Error('Dữ liệu câu hỏi không hợp lệ');
    }

    // Kiểm tra API Key Manager
    if (!this.apiKeyManager) {
      console.error('API Key Manager chưa được khởi tạo. Vui lòng kiểm tra file api-keys.txt');
      throw new Error('API Key Manager not initialized');
    }
    
    // Lấy API key hiện tại
    const currentApiKey = this.apiKeyManager.getCurrentApiKey();
    
    // Chuẩn bị dữ liệu cho Gemini
    const parts = [];
    
    // Tạo prompt dựa trên loại câu hỏi và đáp án
    const prompt = this.createPrompt(questionData);
    parts.push({ text: prompt });
    
    // Thêm ảnh câu hỏi nếu có
    if (questionData.question.type === 'image') {
      try {
        const questionImageData = await this.convertImageToBase64(questionData.question.content);
        parts.push({
          inline_data: {
            mime_type: "image/jpeg",
            data: questionImageData
          }
        });
        console.log('Đã thêm ảnh câu hỏi');
      } catch (error) {
        console.error('Lỗi khi convert ảnh câu hỏi:', error);
        throw new Error('Không thể xử lý ảnh câu hỏi');
      }
    }
    
    // Thêm ảnh các đáp án (chỉ những đáp án có ảnh)
    const maxAnswers = Math.min(questionData.answers.length, 4);
    for (let i = 0; i < maxAnswers; i++) {
      const answer = questionData.answers[i];
      if (answer.type === 'image') {
        try {
          const answerImageData = await this.convertImageToBase64(answer.content);
          parts.push({
            inline_data: {
              mime_type: "image/jpeg", 
              data: answerImageData
            }
          });
          console.log(`Đã thêm ảnh đáp án ${answer.letter}`);
        } catch (error) {
          console.error(`Lỗi khi convert ảnh đáp án ${answer.letter}:`, error);
          // Tiếp tục với các đáp án khác
        }
      }
    }
    
    // Kiểm tra xem có đủ dữ liệu không
    if (parts.length < 1) {
      throw new Error('Không có dữ liệu để phân tích');
    }
    
    // Đối với câu hỏi text + đáp án text, chỉ cần prompt là đủ
    const hasImages = parts.some(part => part.inline_data);
    if (!hasImages && parts.length === 1) {
      console.log('Câu hỏi text + đáp án text, chỉ cần prompt');
    }

    // Parts đã được tạo ở trên với prompt và ảnh
    
    // Tạo AbortController để timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000); // 30 giây timeout
    
    let data;
    try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent?key=${currentApiKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{
            parts: parts
        }],
          generationConfig: {
            temperature: 0.1,
            topK: 1,
            topP: 0.8,
              maxOutputTokens: 4096,
          }
        }),
        signal: controller.signal
    });
      
      clearTimeout(timeoutId);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('API Error Response:', errorText);
        
        // Cập nhật dấu chấm button "Nộp bài" để báo lỗi ngay lập tức
        this.updateSubmitButtonDot(true);
      
      // Kiểm tra xem có thể chuyển sang key khác không
      const error = new Error(`API Error: ${response.status} - ${errorText}`);
      const canRotate = await this.apiKeyManager.handleApiError(error);
      
      if (canRotate) {
        console.log('Retrying with next API key...');
        // Thử lại với key mới
        return await this.sendToGemini(questionData);
      }
      
      throw error;
    }

    try {
      data = await response.json();
      console.log('API Response:', data);
    } catch (jsonError) {
      console.error('Lỗi parse JSON:', jsonError);
      const textResponse = await response.text();
      console.error('Response text:', textResponse);
      throw new Error('API trả về dữ liệu không phải JSON: ' + textResponse);
      }
      
    } catch (error) {
      clearTimeout(timeoutId);
      
      // Cập nhật dấu chấm button "Nộp bài" để báo lỗi
      this.updateSubmitButtonDot(true);
      
      if (error.name === 'AbortError') {
        throw new Error('Request timeout - API không phản hồi trong 30 giây');
      }
      throw error;
    }
    
    // Kiểm tra cấu trúc response
    if (!data.candidates || data.candidates.length === 0) {
      console.error('Không có candidates trong response:', data);
      this.updateSubmitButtonDot(true);
      throw new Error('Không có kết quả từ API');
    }
    
    const candidate = data.candidates[0];
    console.log('Candidate:', candidate);
    
    if (!candidate) {
      console.error('Không có candidate trong response');
      this.updateSubmitButtonDot(true);
      throw new Error('Không có candidate trong response');
    }
    
    // Kiểm tra finishReason
    if (candidate.finishReason === 'MAX_TOKENS') {
      console.warn('Response bị cắt ngắn do giới hạn token');
      // Vẫn tiếp tục xử lý nếu có content
    }
    
    if (!candidate.content) {
      console.error('Candidate không có content:', candidate);
      this.updateSubmitButtonDot(true);
      throw new Error('Candidate không có content');
    }
    
    // Kiểm tra nếu content có role là 'model' (response bị cắt ngắn)
    if (candidate.content.role === 'model' && !candidate.content.parts) {
      console.warn('Response bị cắt ngắn, thử parse từ finishReason');
      if (candidate.finishReason === 'MAX_TOKENS') {
        throw new Error('Response bị cắt ngắn do giới hạn token. Vui lòng thử lại với câu hỏi ngắn hơn.');
      }
      throw new Error('Response không có nội dung hợp lệ');
    }
    
    if (!candidate.content.parts) {
      console.error('Content không có parts:', candidate.content);
      this.updateSubmitButtonDot(true);
      throw new Error('Content không có parts');
    }
    
    if (candidate.content.parts.length === 0) {
      console.error('Parts array rỗng:', candidate.content.parts);
      this.updateSubmitButtonDot(true);
      throw new Error('Parts array rỗng');
    }
    
    console.log('Parts:', candidate.content.parts);
    
    const result = candidate.content.parts[0].text;
    
    if (!result) {
      this.updateSubmitButtonDot(true);
      throw new Error('Không có nội dung trả về từ API');
    }
    
    console.log('API Result:', result);
    
    // Reset retry count khi API call thành công
    if (this.apiKeyManager) {
      this.apiKeyManager.resetRetryCount();
    }
    
    // Cập nhật dấu chấm button "Nộp bài" để báo thành công
    this.updateSubmitButtonDot(false);
    
    // Trích xuất đáp án từ kết quả
    console.log('Parsing result:', result);
    
    // Tìm "ĐÁP ÁN: [A-D]" ở cuối response
    const answerMatch = result.match(/ĐÁP ÁN:\s*([A-D])\s*$/i);
    if (answerMatch) {
      console.log('Found answer:', answerMatch[1]);
      return {
        answer: answerMatch[1],
        explanation: 'Đáp án được xác định'
      };
    }
    
    // Fallback: tìm chữ cái cuối cùng trong response
    const lastLetterMatch = result.match(/([A-D])\s*$/);
    if (lastLetterMatch) {
      console.log('Found last letter:', lastLetterMatch[1]);
      return {
        answer: lastLetterMatch[1],
        explanation: 'Đáp án được xác định từ chữ cái cuối'
      };
    }
    
      // Fallback: tìm chữ cái đầu tiên trong kết quả
    const firstLetterMatch = result.match(/([A-D])/);
    if (firstLetterMatch) {
      console.log('Found first letter:', firstLetterMatch[1]);
        return {
        answer: firstLetterMatch[1],
        explanation: 'Đáp án được xác định từ chữ cái đầu'
        };
        }
    
    // Nếu không tìm thấy chữ cái nào
    console.error('Cannot find answer letter in result:', result);
    this.updateSvgIndicator(true);
        throw new Error('Không thể trích xuất đáp án từ response: ' + result);
  }

  markCorrectAnswerWithDotAndColor(correctLetter, answers) {
    if (!correctLetter) return;

    console.log('Marking correct answer:', correctLetter);
    console.log('Available answers:', answers.map(ans => ans.letter));

    // Tìm đáp án đúng và thêm dấu chấm + màu sắc
    const correctAnswer = answers.find(ans => ans.letter === correctLetter);
    if (correctAnswer) {
      console.log('Found correct answer element:', correctAnswer.letter);
      
      // Tìm button đáp án để sửa border-radius thành 46%
      const buttonElement = correctAnswer.element.querySelector('button, [class*="button"], [class*="btn"]');
      if (buttonElement) {
        // Sửa border-radius của button thành 46%
        buttonElement.style.borderRadius = '46%';
        console.log('Modified button border-radius to 46%');
      }
      
      // Không thêm màu sắc để tránh bị phát hiện, chỉ sửa border-radius của button
          } else {
      console.error('Cannot find correct answer element for letter:', correctLetter);
      console.error('Available answers:', answers.map(ans => ans.letter));
    }
  }

  showNotification(message, type = 'info') {
    if (this.minimalMode) {
      // Tắt toàn bộ thông báo khi ở chế độ tối giản (mặc định)
      console.log('Notification blocked (minimal mode):', message);
      return;
    }
    // Xóa thông báo cũ trước khi tạo mới
    const existingNotifications = document.querySelectorAll('.azota-gemini-notification');
    existingNotifications.forEach(notif => {
      if (notif.parentNode) {
        notif.parentNode.removeChild(notif);
      }
    });
    
    // Tạo notification element
    const notification = document.createElement('div');
    notification.className = `azota-gemini-notification azota-gemini-${type}`;
    notification.textContent = message;
    
    // Thêm vào body
    document.body.appendChild(notification);
    
    // Tự động xóa sau 3 giây
    setTimeout(() => {
      if (notification.parentNode) {
        notification.parentNode.removeChild(notification);
      }
    }, 3000);
  }
}

// Khởi tạo extension khi trang load xong
function initExtension() {
  try {
    new AzotaGeminiHelper();
  } catch (error) {
    console.error('Lỗi khởi tạo extension:', error);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initExtension);
} else {
  // Nếu DOM đã load xong, chờ một chút để đảm bảo các element đã render
  setTimeout(initExtension, 100);
}
