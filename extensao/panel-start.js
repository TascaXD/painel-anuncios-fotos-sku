await navigator.locks.request("fotos-por-sku-panel", { ifAvailable: true }, async (lock) => {
  if (!lock) {
    const message = document.createElement("p");
    message.textContent = "Fotos por SKU já está aberto em outra aba. Volte à primeira aba para continuar.";
    document.querySelector("main").replaceChildren(message);
    return;
  }

  await import("./workspace.js");
  // Keep the lock until the document closes so only one panel writes the queue.
  await new Promise(() => {});
});
