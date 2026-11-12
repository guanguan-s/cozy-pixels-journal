const unconfirmed = () => { throw Object.assign(Error('STORAGE_UNCONFIRMED'), { code: 'STORAGE_UNCONFIRMED' }); };
const validFileID = fileID => typeof fileID === 'string' && /^cloud:\/\/[^/]+\/[^?#\\\s]+$/.test(fileID);
function missing(error) {
  return !!error && (error.code === 'STORAGE_FILE_NONEXIST' || (error.errCode === -1 && typeof error.errMsg === 'string' && /(?:^|[^A-Za-z0-9_])STORAGE_FILE_NONEXIST(?:$|[^A-Za-z0-9_])/.test(error.errMsg)));
}
function createMediaStorage(cloud) {
  async function read(fileID) {
    if (!validFileID(fileID)) unconfirmed();
    const result = await cloud.downloadFile({ fileID });
    if (!result || !Buffer.isBuffer(result.fileContent)) unconfirmed();
    return result.fileContent;
  }
  return {
    async upload(cloudPath, buffer) {
      if (typeof cloudPath !== 'string' || !/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(cloudPath) || cloudPath.split('/').some(part => part === '.' || part === '..') || !Buffer.isBuffer(buffer)) unconfirmed();
      // An uncertain result must remain uncertain; the caller owns recovery.
      const result = await cloud.uploadFile({ cloudPath, fileContent: buffer });
      if (!result || !validFileID(result.fileID) || result.fileID.slice(result.fileID.indexOf('/', 8) + 1) !== cloudPath) unconfirmed();
      return result.fileID;
    },
    read,
    async remove(fileID) {
      if (!validFileID(fileID)) unconfirmed();
      const result = await cloud.deleteFile({ fileList: [fileID] });
      const item = result && result.fileList && result.fileList[0];
      if (!item || result.fileList.length !== 1 || item.fileID !== fileID || ![0, -503003].includes(item.status)) unconfirmed();
    },
    async absent(fileID) {
      try { await read(fileID); return false; }
      catch (error) { if (missing(error)) return true; throw error; }
    }
  };
}
exports.createMediaStorage = createMediaStorage;
