// src/workers/dataWorker.ts

self.onmessage = (e: MessageEvent) => {
  const { type, payload } = e.data;

  switch (type) {
    case 'PROCESS_BIG_DATA':
      console.log('Worker: Iniciando procesamiento masivo de datos...');
      const startTime = performance.now();
      
      // Simulación de carga matemática pesada (Ej: Cruce Maestro de millones de filas)
      let sum = 0;
      const iterations = payload.iterations || 10_000_000;
      
      for (let i = 0; i < iterations; i++) {
        sum += Math.sqrt(i) * Math.sin(i);
      }
      
      const endTime = performance.now();
      
      self.postMessage({
        type: 'PROCESS_COMPLETE',
        result: {
          sum,
          timeTakenMs: Math.round(endTime - startTime)
        }
      });
      break;
      
    case 'VERIFY_INTEGRITY':
      // Otro posible caso de uso pesado: Validar hashes
      self.postMessage({
        type: 'INTEGRITY_COMPLETE',
        status: 'OK'
      });
      break;
      
    default:
      self.postMessage({ type: 'ERROR', message: 'Comando desconocido' });
  }
};
