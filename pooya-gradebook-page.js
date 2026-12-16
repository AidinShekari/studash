// Watch only the authenticated gradebook page, including when Pooya loads it in a frame.
(function () {
  let timer;
  function send() {
    const items = StudashPooyaGradebook.parse(document);
    if (items.length) chrome.runtime.sendMessage({ action: "POOYA_GRADES_SCRAPED", items }).catch(() => {});
  }
  send();
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(send, 350);
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
})();
