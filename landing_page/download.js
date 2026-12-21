document.addEventListener('DOMContentLoaded', () => {
  // Inject toast container if it doesn't exist
  if (!document.getElementById('maki-toast-container')) {
    const container = document.createElement('div');
    container.id = 'maki-toast-container';
    container.style.cssText = `
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 9999;
      display: flex;
      flex-direction: column;
      gap: 12px;
      pointer-events: none;
    `;
    document.body.appendChild(container);
  }

  window.showMakiToast = (title, message, color = '#00e5ff') => {
    const container = document.getElementById('maki-toast-container');
    const toast = document.createElement('div');
    
    toast.style.cssText = `
      background: rgba(10, 10, 15, 0.9);
      backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-left: 4px solid ${color};
      color: #fff;
      padding: 16px 20px;
      clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px));
      box-shadow: 0 10px 30px rgba(0,0,0,0.5);
      width: 320px;
      transform: translateX(120%);
      opacity: 0;
      transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);
      pointer-events: auto;
    `;
    
    toast.innerHTML = `
      <div style="font-weight: 800; font-size: 14px; margin-bottom: 4px; color: ${color};">${title}</div>
      <div style="font-size: 13px; color: #9ca3af; line-height: 1.4;">${message}</div>
    `;
    
    container.appendChild(toast);
    
    // Animate in
    requestAnimationFrame(() => {
      toast.style.transform = 'translateX(0)';
      toast.style.opacity = '1';
    });
    
    // Remove after 4 seconds
    setTimeout(() => {
      toast.style.transform = 'translateX(120%)';
      toast.style.opacity = '0';
      setTimeout(() => {
        toast.remove();
      }, 400);
    }, 4000);
  };

  // Bind to download buttons (.dl-btn)
  const dlButtons = document.querySelectorAll('.dl-btn');
  dlButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      
      const text = btn.innerText.toLowerCase();
      let os = 'Archivo';
      let url = '';
      
      if (text.includes('windows')) {
        os = 'Windows';
        url = 'https://github.com/makiran98/makipartner-releases/releases/download/v1.0.0/MakiPartner-Windows-1.0.0.exe';
      } else if (text.includes('mac')) {
        os = 'macOS';
      } else if (text.includes('linux')) {
        os = 'Linux';
        url = 'https://github.com/makiran98/makipartner-releases/releases/download/v1.0.0/MakiPartner-Linux-1.0.0.zip';
      }
      
      // Determine module color
      let color = '#00e5ff'; // Default cyan
      if (document.title.includes('MakiAudit')) color = '#facc15';
      else if (document.title.includes('MakiLegal')) color = '#f43f5e';
      else if (document.title.includes('MakiTec')) color = '#3b82f6';
      else if (document.title.includes('MakiBots')) color = '#10b981';

      if (url) {
        showMakiToast(
          'Descarga Iniciada',
          `El instalador para ${os} se está descargando desde los servidores seguros.`,
          color
        );
        setTimeout(() => { window.location.href = url; }, 800);
      } else {
        showMakiToast(
          'Próximamente',
          `La versión para ${os} estará disponible en las próximas semanas.`,
          '#f43f5e'
        );
      }
    });
  });
});

// Global download override for MakiPartner cards
window.downloadApp = (osKey) => {
  let os = osKey === 'win' ? 'Windows' : (osKey === 'mac' ? 'macOS' : 'Linux');
  let url = '';
  
  if (osKey === 'win') url = 'https://github.com/makiran98/makipartner-releases/releases/download/v1.0.0/MakiPartner-Windows-1.0.0.exe';
  if (osKey === 'linux') url = 'https://github.com/makiran98/makipartner-releases/releases/download/v1.0.0/MakiPartner-Linux-1.0.0.zip';
  
  if (url) {
    if (window.showMakiToast) {
      window.showMakiToast(
        'Descarga Iniciada',
        `Descargando instalador seguro de MakiPartner para ${os}...`,
        '#00e5ff'
      );
    } else {
      alert(`Descargando instalador para ${os}...`);
    }
    setTimeout(() => { window.location.href = url; }, 800);
  } else {
    if (window.showMakiToast) {
      window.showMakiToast('Aviso', 'La versión para macOS estará disponible próximamente.', '#f43f5e');
    } else {
      alert('La versión para macOS estará disponible próximamente.');
    }
  }
};
