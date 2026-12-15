// A native main executable gives ZeroFile its own Mach-O UUID for macOS
// Local Network privacy (TN3179). Electron still launches its stock helpers.
#include <cstdlib>
#include <cstdio>
#include <fcntl.h>
#include <unistd.h>

extern "C" int ElectronMain(int, char**);
extern "C" int ElectronInitializeICUandStartNode(int, char**);
namespace electron::fuses { bool IsRunAsNodeEnabled(); }

int main(int argc, char** argv) {
  // A Finder launch need not supply all of the standard streams.
  for (int fd = 0; fd < 3; ++fd) {
    if (fcntl(fd, F_GETFD) < 0) {
      int nullfd = open("/dev/null", fd == 0 ? O_RDONLY : O_WRONLY);
      if (nullfd < 0) return 1;
      if (nullfd != fd) {
        dup2(nullfd, fd);
        close(nullfd);
      }
    }
  }
  const char* mode = std::getenv("ELECTRON_RUN_AS_NODE");
  if (mode && *mode && electron::fuses::IsRunAsNodeEnabled())
    return ElectronInitializeICUandStartNode(argc, argv);
  return ElectronMain(argc, argv);
}
