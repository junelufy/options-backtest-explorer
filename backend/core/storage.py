import os
import json
from typing import Optional, Dict, List

PERSIST_DIR = os.path.join(os.getcwd(), "tmp_uploads")


class FileMetadata:
    def __init__(self, file_id: str, filename: str, row_count: int, persisted: bool = False):
        self.file_id = file_id
        self.filename = filename
        self.row_count = row_count
        self.persisted = persisted

    def to_dict(self):
        return {
            "fileId": self.file_id,
            "filename": self.filename,
            "rowCount": self.row_count,
            "persisted": self.persisted,
        }


class Storage:
    def __init__(self):
        self.files: Dict[str, str] = {}
        self.metadata: Dict[str, FileMetadata] = {}
        self._restore_persisted()

    def save_file(self, file_id: str, content: str, filename: str = "unknown", row_count: int = 0):
        self.files[file_id] = content
        self.metadata[file_id] = FileMetadata(file_id, filename, row_count)

    def get_file(self, file_id: str) -> Optional[str]:
        return self.files.get(file_id)

    def list_files(self) -> List[dict]:
        return [m.to_dict() for m in self.metadata.values()]

    def persist_file(self, file_id: str) -> bool:
        content = self.files.get(file_id)
        meta = self.metadata.get(file_id)
        if content is None or meta is None:
            return False
        os.makedirs(PERSIST_DIR, exist_ok=True)
        data_path = os.path.join(PERSIST_DIR, f"{file_id}.csv")
        meta_path = os.path.join(PERSIST_DIR, f"{file_id}.json")
        with open(data_path, "w") as f:
            f.write(content)
        with open(meta_path, "w") as f:
            json.dump({"filename": meta.filename, "row_count": meta.row_count}, f)
        meta.persisted = True
        return True

    def _restore_persisted(self):
        if not os.path.isdir(PERSIST_DIR):
            return
        for fname in os.listdir(PERSIST_DIR):
            if not fname.endswith(".csv"):
                continue
            file_id = fname.replace(".csv", "")
            data_path = os.path.join(PERSIST_DIR, fname)
            meta_path = os.path.join(PERSIST_DIR, f"{file_id}.json")
            try:
                with open(data_path, "r") as f:
                    content = f.read()
                filename = "restored"
                row_count = len(content.strip().split("\n")) - 1
                if os.path.exists(meta_path):
                    with open(meta_path, "r") as f:
                        info = json.load(f)
                        filename = info.get("filename", "restored")
                        row_count = info.get("row_count", row_count)
                self.files[file_id] = content
                self.metadata[file_id] = FileMetadata(file_id, filename, row_count, persisted=True)
            except Exception:
                continue


storage = Storage()
