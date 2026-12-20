import datetime
import unittest

from companion.install import eligible_phones, profile_allows, select_phone


def device(kind="iPhone", reality="physical", paired="paired", tunnel="connected"):
    return {
        "identifier": "example",
        "hardwareProperties": {"deviceType": kind, "reality": reality, "udid": "registered"},
        "connectionProperties": {"pairingState": paired, "tunnelState": tunnel},
        "deviceProperties": {"name": "测试机"},
    }


class CompanionInstallTests(unittest.TestCase):
    def test_only_connected_paired_physical_iphones(self):
        phone = device()
        self.assertEqual(eligible_phones([{}, device("iPad"), device(reality="simulated"),
                                         device(tunnel="disconnected"), device(paired="unpaired"), phone]), [phone])

    def test_install_requires_explicit_selection_even_with_one_phone(self):
        phones = [device()]
        for choice in ["", "0", "2", "-1", "no"]:
            self.assertIsNone(select_phone(phones, choice))
        self.assertIs(select_phone(phones, "1"), phones[0])

    def test_profile_must_be_current_and_cover_phone(self):
        now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
        profile = {"ProvisionedDevices": ["registered"], "ExpirationDate": now + datetime.timedelta(days=1)}
        self.assertTrue(profile_allows(profile, device()))
        aware = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=1)
        self.assertTrue(profile_allows({**profile, "ExpirationDate": aware}, device()))
        self.assertFalse(profile_allows({**profile, "ProvisionedDevices": ["different"]}, device()))
        self.assertFalse(profile_allows({**profile, "ExpirationDate": now - datetime.timedelta(days=1)}, device()))
