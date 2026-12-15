"""Check the Apple-signed Developer ID profile before embedding it in ZeroFile."""
import datetime
import hashlib
import plistlib
import re
import subprocess
import sys
from pathlib import Path


def verify(profile, team, identity):
    ent = profile["Entitlements"]
    app_id = team + ".com.zerofile.desktop"
    topology = "com.apple.developer.networking.topology-observation"
    if not (
        re.fullmatch(r"[A-Z0-9]{10}", team)
        and profile["TeamIdentifier"] == [team]
        and "OSX" in profile["Platform"]
        and profile.get("ProvisionsAllDevices") is True
        and "ProvisionedDevices" not in profile
        and profile["ExpirationDate"] > datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
        and ent.get("com.apple.application-identifier") == app_id
        and ent.get("com.apple.developer.team-identifier") == team
        and ent.get(topology) is True
        and not ent.get("com.apple.security.get-task-allow")
        and not ent.get("get-task-allow")
        and any(hashlib.sha1(c).hexdigest().upper() == identity for c in profile["DeveloperCertificates"])
    ):
        raise ValueError("Expected a current ZeroFile Developer ID profile with network topology access matching the signing identity")
    return {
        "com.apple.application-identifier": app_id,
        "com.apple.developer.team-identifier": team,
        topology: True,
        "com.apple.security.cs.allow-jit": True,
    }


if __name__ == "__main__":
    source, team, identity, directory = sys.argv[1:]
    profile = plistlib.loads(subprocess.check_output(["security", "cms", "-D", "-i", source]))
    entitlements = verify(profile, team, identity)
    Path(directory, "app.plist").write_bytes(plistlib.dumps(entitlements))
    Path(directory, "jit.plist").write_bytes(plistlib.dumps({"com.apple.security.cs.allow-jit": True}))
