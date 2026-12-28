{
  "targets": [
    {
      "target_name": "mac_glass",
      "conditions": [
        ["OS=='mac'", {
          "sources": ["mac_glass.mm"],
          "defines": ["NAPI_VERSION=8"],
          "link_settings": { "libraries": ["-framework AppKit"] },
          "xcode_settings": {
            "CLANG_ENABLE_OBJC_ARC": "YES",
            "CLANG_CXX_LANGUAGE_STANDARD": "c++20",
            "GCC_ENABLE_CPP_EXCEPTIONS": "YES",
            "MACOSX_DEPLOYMENT_TARGET": "14.4",
            "OTHER_CFLAGS": ["-Wall", "-Wextra", "-Wunguarded-availability-new"]
          }
        }, {
          "type": "none"
        }]
      ]
    }
  ]
}
