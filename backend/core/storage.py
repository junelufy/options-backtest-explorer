class Storage:
    def __init__(self):
        self.files = {}

    def save_file(self, file_id: str, content: str):
        self.files[file_id] = content

    def get_file(self, file_id: str) -> str:
        return self.files.get(file_id)

storage = Storage()