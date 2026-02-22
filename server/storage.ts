export interface IStorage {
  saveFile(fileId: string, content: string): Promise<void>;
  getFile(fileId: string): Promise<string | undefined>;
}

export class MemStorage implements IStorage {
  private files: Map<string, string>;

  constructor() {
    this.files = new Map();
  }

  async saveFile(fileId: string, content: string): Promise<void> {
    this.files.set(fileId, content);
  }

  async getFile(fileId: string): Promise<string | undefined> {
    return this.files.get(fileId);
  }
}

export const storage = new MemStorage();