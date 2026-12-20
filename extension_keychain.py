"""Store manual HTTP bearer tokens in this Mac's login keychain, outside the registry."""

import ctypes as c
from ctypes.util import find_library

SERVICE = b"local.mac.LocalAgentDesktop.mcp"
NOT_FOUND = -25300


def api():
    security = c.CDLL(find_library("Security"))
    security.SecKeychainFindGenericPassword.argtypes = [c.c_void_p, c.c_uint32, c.c_char_p, c.c_uint32, c.c_char_p,
                                                         c.POINTER(c.c_uint32), c.POINTER(c.c_void_p), c.POINTER(c.c_void_p)]
    security.SecKeychainAddGenericPassword.argtypes = [c.c_void_p, c.c_uint32, c.c_char_p, c.c_uint32, c.c_char_p,
                                                        c.c_uint32, c.c_char_p, c.c_void_p]
    security.SecKeychainItemModifyAttributesAndData.argtypes = [c.c_void_p, c.c_void_p, c.c_uint32, c.c_char_p]
    security.SecKeychainItemDelete.argtypes = [c.c_void_p]
    security.SecKeychainItemFreeContent.argtypes = [c.c_void_p, c.c_void_p]
    return security


def check(status):
    if status:
        raise ValueError(f"无法访问此连接在 macOS 钥匙串中的令牌（系统状态 {status}）")


def token(account, operation, value=None, *, service=SERVICE):
    sec = api()
    key = account.encode()
    args = (None, len(service), service, len(key), key)
    length, data, item = c.c_uint32(), c.c_void_p(), c.c_void_p()
    read = operation == "get"
    status = sec.SecKeychainFindGenericPassword(*args, c.byref(length) if read else None,
                                                 c.byref(data) if read else None, c.byref(item))
    try:
        if operation == "exists":
            if status == NOT_FOUND:
                return False
            check(status)
            return True
        if status == NOT_FOUND and operation == "delete":
            return
        if operation == "set":
            secret = value.encode()
            if status == NOT_FOUND:
                check(sec.SecKeychainAddGenericPassword(*args, len(secret), secret, None))
            else:
                check(status)
                check(sec.SecKeychainItemModifyAttributesAndData(item, None, len(secret), secret))
            return
        check(status)
        if read:
            return c.string_at(data, length.value).decode()
        check(sec.SecKeychainItemDelete(item))
    finally:
        if data:
            sec.SecKeychainItemFreeContent(None, data)
        if item:
            c.CDLL(find_library("CoreFoundation")).CFRelease(item)
