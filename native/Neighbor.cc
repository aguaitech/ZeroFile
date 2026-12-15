// Resolve one IPv4 neighbor on the selected interface. On macOS 27 the
// calling executable must have Apple's Network Topology Observation capability.
#include <node_api.h>
#include <arpa/inet.h>
#include <net/if.h>
#include <net/if_dl.h>
#include <net/route.h>
#include <sys/sysctl.h>
#include <cstddef>
#include <cstdio>
#include <cstring>
#include <vector>

static bool lookup(unsigned index, in_addr ip, char output[18]) {
    int query[] = {CTL_NET, PF_ROUTE, 0, AF_INET, NET_RT_FLAGS, RTF_LLINFO};
    size_t size = 0;
    if (sysctl(query, 6, nullptr, &size, nullptr, 0) || !size) return false;
    std::vector<unsigned char> entries(size);
    if (sysctl(query, 6, entries.data(), &size, nullptr, 0)) return false;
    for (size_t pos = 0; pos + sizeof(rt_msghdr) <= size;) {
        rt_msghdr route;
        memcpy(&route, entries.data()+pos, sizeof(route));
        if (route.rtm_msglen < sizeof(route) || route.rtm_msglen > size-pos) break;
        auto bytes = entries.data()+pos+sizeof(route);
        auto end = entries.data()+pos+route.rtm_msglen;
        pos += route.rtm_msglen;
        if (route.rtm_index != index || (route.rtm_addrs & (RTA_DST|RTA_GATEWAY)) != (RTA_DST|RTA_GATEWAY)) continue;
        if (size_t(end-bytes) < sizeof(sockaddr_in)) continue;
        sockaddr_in dst;
        memcpy(&dst, bytes, sizeof(dst));
        if (dst.sin_family != AF_INET || dst.sin_addr.s_addr != ip.s_addr) continue;
        size_t skip = (dst.sin_len+3u)&~3u;
        if (skip < sizeof(dst) || skip > size_t(end-bytes)) continue;
        bytes += skip;
        constexpr size_t header = offsetof(sockaddr_dl,sdl_data);
        if (size_t(end-bytes) < header) continue;
        sockaddr_dl link{};
        memcpy(&link,bytes,header);
        if (link.sdl_family != AF_LINK || link.sdl_alen != 6 ||
            header+link.sdl_nlen+6 > link.sdl_len || link.sdl_len > end-bytes) continue;
        auto mac = bytes + header + link.sdl_nlen;
        snprintf(output,18,"%02x:%02x:%02x:%02x:%02x:%02x",mac[0],mac[1],mac[2],mac[3],mac[4],mac[5]);
        return true;
    }
    return false;
}

static napi_value neighbor(napi_env env, napi_callback_info info) {
    napi_value args[2], value;
    size_t argc=2;
    napi_get_cb_info(env, info, &argc, args, nullptr, nullptr);
    char iface[IFNAMSIZ], address[INET_ADDRSTRLEN], mac[18];
    in_addr ip{};
    if (argc!=2 || napi_get_value_string_utf8(env,args[0],iface,sizeof(iface),nullptr)!=napi_ok ||
        napi_get_value_string_utf8(env,args[1],address,sizeof(address),nullptr)!=napi_ok ||
        inet_pton(AF_INET,address,&ip)!=1) return nullptr;
    unsigned index=if_nametoindex(iface);
    if (!index || !lookup(index,ip,mac)) return nullptr;
    napi_create_string_utf8(env,mac,NAPI_AUTO_LENGTH,&value);
    return value;
}

NAPI_MODULE_INIT() {
    napi_value fn;
    napi_create_function(env,"neighbor",NAPI_AUTO_LENGTH,neighbor,nullptr,&fn);
    return fn;
}
