// Custom Modal System - Beautiful and Attractive Popups
(function() {
  'use strict';

  // Create modal HTML structure
  function createModalHTML() {
    // Check if modal already exists
    if (document.getElementById('customModal')) {
      return;
    }
    
    // Check if body exists
    if (!document.body) {
      return;
    }
    
    const modalHTML = `
      <div id="customModal" class="custom-modal">
        <div class="custom-modal-overlay"></div>
        <div class="custom-modal-container">
          <div class="custom-modal-content">
            <div class="custom-modal-icon">
              <i class="fas" id="modalIcon"></i>
            </div>
            <h3 class="custom-modal-title" id="modalTitle"></h3>
            <p class="custom-modal-message" id="modalMessage"></p>
            <div class="custom-modal-buttons" id="modalButtons"></div>
          </div>
        </div>
      </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
  }

  // Initialize modal when DOM is ready
  function initModal() {
    if (document.body) {
      createModalHTML();
    } else {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', createModalHTML);
      } else {
        // Fallback: try again after a short delay
        setTimeout(createModalHTML, 10);
      }
    }
  }
  
  initModal();

  // Show modal function
  function showModal(options) {
    // Ensure modal exists
    if (!document.getElementById('customModal')) {
      createModalHTML();
    }
    
    const modal = document.getElementById('customModal');
    const overlay = modal.querySelector('.custom-modal-overlay');
    const container = modal.querySelector('.custom-modal-container');
    const icon = document.getElementById('modalIcon');
    const title = document.getElementById('modalTitle');
    const message = document.getElementById('modalMessage');
    const buttons = document.getElementById('modalButtons');

    // Set icon based on type
    const iconMap = {
      success: 'fa-check-circle',
      error: 'fa-exclamation-circle',
      warning: 'fa-exclamation-triangle',
      info: 'fa-info-circle',
      question: 'fa-question-circle'
    };
    
    const iconClass = iconMap[options.type] || iconMap.info;
    icon.className = `fas ${iconClass}`;
    
    // Set colors based on type
    const colorMap = {
      success: '#10b981',
      error: '#ef4444',
      warning: '#f59e0b',
      info: '#3b82f6',
      question: '#8b5cf6'
    };
    
    const color = colorMap[options.type] || colorMap.info;
    container.style.setProperty('--modal-color', color);
    icon.style.color = color;

    // Set title and message
    title.textContent = options.title || '';
    message.textContent = options.message || '';
    
    // Handle multiline messages
    if (options.message && options.message.includes('\n')) {
      message.innerHTML = options.message.split('\n').map(line => 
        line.trim() ? `<div>${line}</div>` : '<br>'
      ).join('');
    }

    // Clear and create buttons
    buttons.innerHTML = '';
    
    if (options.confirm) {
      // Confirm dialog - two buttons
      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'custom-modal-btn custom-modal-btn-cancel';
      cancelBtn.textContent = options.cancelText || 'Cancel';
      cancelBtn.onclick = () => {
        hideModal();
        if (options.onCancel) options.onCancel();
        if (options.resolve) options.resolve(false);
      };
      
      const confirmBtn = document.createElement('button');
      confirmBtn.className = 'custom-modal-btn custom-modal-btn-confirm';
      confirmBtn.textContent = options.confirmText || 'OK';
      confirmBtn.onclick = () => {
        hideModal();
        if (options.onConfirm) options.onConfirm();
        if (options.resolve) options.resolve(true);
      };
      
      buttons.appendChild(cancelBtn);
      buttons.appendChild(confirmBtn);
    } else {
      // Alert dialog - single button
      const okBtn = document.createElement('button');
      okBtn.className = 'custom-modal-btn custom-modal-btn-ok';
      okBtn.textContent = options.buttonText || 'OK';
      okBtn.onclick = () => {
        hideModal();
        if (options.onClose) options.onClose();
        if (options.resolve) options.resolve();
      };
      
      buttons.appendChild(okBtn);
    }

    // Show modal with animation
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
    
    // Focus on first button
    setTimeout(() => {
      const firstBtn = buttons.querySelector('button');
      if (firstBtn) firstBtn.focus();
    }, 100);
  }

  // Hide modal function
  function hideModal() {
    const modal = document.getElementById('customModal');
    modal.classList.remove('show');
    document.body.style.overflow = '';
  }

  // Close on overlay click
  document.addEventListener('click', (e) => {
    const modal = document.getElementById('customModal');
    if (modal && e.target.classList.contains('custom-modal-overlay')) {
      hideModal();
    }
  });

  // Close on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const modal = document.getElementById('customModal');
      if (modal && modal.classList.contains('show')) {
        hideModal();
      }
    }
  });

  // Custom Alert function
  window.customAlert = function(message, type = 'info', title = '') {
    return new Promise((resolve) => {
      showModal({
        message: message,
        type: type,
        title: title,
        resolve: resolve
      });
    });
  };

  // Custom Confirm function
  window.customConfirm = function(message, type = 'question', title = '') {
    return new Promise((resolve) => {
      showModal({
        message: message,
        type: type,
        title: title,
        confirm: true,
        resolve: resolve
      });
    });
  };

  // Override native alert and confirm functions
  window.originalAlert = window.alert;
  window.originalConfirm = window.confirm;

  window.alert = function(message) {
    // Determine type based on message content
    let type = 'info';
    const msg = String(message).toLowerCase();
    
    // Error indicators
    if (msg.includes('error') || msg.includes('exists') || msg.includes('দরকার') || 
        msg.includes('প্রয়োজন') || msg.includes('invalid') || msg.includes('failed') ||
        msg.includes('wrong') || msg.includes('incorrect') || msg.includes('not found')) {
      type = 'error';
    } 
    // Success indicators
    else if (msg.includes('success') || msg.includes('সফল') || msg.includes('স্বাগতম') || 
             msg.includes('welcome') || msg.includes('added') || msg.includes('created') ||
             msg.includes('saved') || msg.includes('completed')) {
      type = 'success';
    } 
    // Warning indicators
    else if (msg.includes('warning') || msg.includes('caution') || msg.includes('attention')) {
      type = 'warning';
    }
    
    return customAlert(message, type);
  };

  window.confirm = function(message) {
    return customConfirm(message, 'question');
  };

})();

