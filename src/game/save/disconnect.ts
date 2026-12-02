/** "Desconectar": memória primeiro (a sessão aberta não regrava), depois o save; a chave de ativação fica; por fim sai do jogo. */
export function disconnectGame(memory: { wipe(): void }, save: { wipeGame(): void }, exit: () => void): void {
  memory.wipe();
  save.wipeGame();
  exit();
}
